// K2 · alta (suma), edición (reemplazo) y baja de existencias. Reglas 6.14, 6.15 y 6.21 (api.md §4.3).
// Todo dentro de una unidad de trabajo: si algo falla no queda ni producto, ni existencias, ni movimientos a medias.
import { normalizarSku } from '../../../dominio/entidades/producto.js';
import { ErrorConflicto, ErrorNoEncontrado, ErrorValidacion } from '../../../dominio/errores.js';
import * as F5 from '../../../dominio/reglas-campos/producto.js';
import { bajaDeProducto, existenciasResultantes, tallasDelModelo } from '../../../dominio/reglas-negocio/inventario.js';
import { ejecutar } from '../../comun/unidad-de-trabajo.js';
import { datosGenerales, exigirInventario, exigirSucursales, registrarDiferencias, representarProducto, sucursalesManejables } from './_comun.js';

/** Texto de la confirmación de suma (K2 / 6.14). */
export function textoConfirmarSuma(sku, nombre) {
  return `El SKU ${sku} ya existe (${nombre}). Los pares que escribiste se SUMARÁN a sus existencias actuales. ¿Continuar?`;
}

const confirmado = (v) => v === true || ['true', '1', 'si', 'sí', 'on'].includes(String(v ?? '').toLowerCase());
const listaIds = (v) => (Array.isArray(v) ? v : v === undefined || v === null || v === '' ? [] : [v]);

/** Valida F5 + matriz con las sucursales manejables; lanza 403/400. */
async function validarF5(contenedor, contexto, datos, { edicion }) {
  exigirInventario(contexto);
  const todas = await contenedor.repos.sucursales.listar();
  exigirSucursales(contexto, listaIds(datos.sucursales), todas);
  const manejables = sucursalesManejables(contexto, todas);
  const v = F5.validar({ ...datos, sucursales: listaIds(datos.sucursales) }, {
    sucursales: manejables,
    edicion,
    rol: contexto.rol,
    sucursalTrabajo: contexto.sucursalTrabajo,
  });
  if (!v.valido) {
    // Los errores de la matriz sin campo propio van juntos en `existencias` (todos a la vez).
    const campos = { ...v.campos };
    const deMatriz = v.errores.filter((e) => !Object.values(v.campos).includes(e));
    if (deMatriz.length) campos.existencias = [campos.existencias, ...deMatriz].filter(Boolean).join(' ');
    throw new ErrorValidacion(campos, v.errores[0]);
  }
  return { valores: v.valores, manejables, todas };
}

/**
 * POST /productos (F5). Si el SKU existe y no viene `confirmarSuma` → 409 con la pregunta de 6.14.
 * Con confirmación: **suma** los pares; nombre, precio y demás datos no cambian.
 * @returns {Promise<{ producto: object, sumado: boolean }>}
 */
export async function agregarProducto(contenedor, contexto, datos = {}) {
  const { valores, manejables } = await validarF5(contenedor, contexto, datos, { edicion: false });
  const sku = normalizarSku(valores.sku);
  const ahora = contenedor.reloj.ahora();
  const sumado = await ejecutar(contenedor, async (repos) => {
    const existente = await repos.productos.obtener(sku);
    if (existente && !confirmado(datos.confirmarSuma)) {
      const texto = textoConfirmarSuma(sku, existente.nombre);
      throw new ErrorConflicto(texto, { requiereConfirmacion: true, nombre: existente.nombre }, { sku: texto });
    }
    const actuales = existente ? await repos.existencias.listar({ sku }) : [];
    const { movimientos } = existenciasResultantes({
      actuales,
      capturadas: valores.existencias,
      sucursalesMarcadas: valores.sucursales,
      sucursalesManejables: manejables.map((s) => s.id),
      modo: 'alta',
    });
    const tallas = tallasDelModelo(existente ?? { tallas: [] }, valores.existencias);
    let producto;
    if (existente) {
      producto = await repos.productos.actualizar(sku, { tallas, actualizadoEn: ahora.toISOString() });
    } else {
      producto = await repos.productos.crear({
        sku,
        ...datosGenerales(valores),
        tallas,
        fotos: [null, null, null, null],
        masVendidoSemilla: false,
        creadoEn: ahora.toISOString(),
        actualizadoEn: ahora.toISOString(),
      });
    }
    for (const m of movimientos) await repos.existencias.sumar(sku, m.sucursalId, m.talla, m.diferencia);
    await registrarDiferencias(repos, contexto, producto, movimientos, ahora);
    return Boolean(existente);
  });
  return { producto: await representarProducto(contenedor.repos, contexto, sku), sumado };
}

/**
 * PUT /productos/:sku (F5 sin SKU). Las cantidades **reemplazan** las de las sucursales manejables marcadas;
 * las manejables desmarcadas quedan en 0 ("Baja en sucursal (desde edición)").
 * @returns {Promise<{ producto: object }>}
 */
export async function editarProducto(contenedor, contexto, datos = {}) {
  exigirInventario(contexto);
  const sku = normalizarSku(datos.sku ?? '');
  const existente = sku ? await contenedor.repos.productos.obtener(sku) : null;
  if (!existente) throw new ErrorNoEncontrado('M-GEN-09');
  const { valores, manejables } = await validarF5(contenedor, contexto, { ...datos, sku }, { edicion: true });
  const ahora = contenedor.reloj.ahora();
  await ejecutar(contenedor, async (repos) => {
    const actuales = await repos.existencias.listar({ sku });
    const { movimientos } = existenciasResultantes({
      actuales,
      capturadas: valores.existencias,
      sucursalesMarcadas: valores.sucursales,
      sucursalesManejables: manejables.map((s) => s.id),
      modo: 'edicion',
    });
    const producto = await repos.productos.actualizar(sku, {
      ...datosGenerales(valores),
      tallas: tallasDelModelo(existente, valores.existencias),
      actualizadoEn: ahora.toISOString(),
    });
    for (const m of movimientos) await repos.existencias.fijar(sku, m.sucursalId, m.talla, m.despues);
    await registrarDiferencias(repos, contexto, producto, movimientos, ahora);
  });
  return { producto: await representarProducto(contenedor.repos, contexto, sku) };
}

/**
 * DELETE /productos/:sku/existencias (6.15): 0 pares en las sucursales manejables; el modelo sigue en el
 * catálogo como agotado. Movimientos `Salida` "Baja de producto".
 * @returns {Promise<{ producto: object }>}
 */
export async function darDeBajaExistencias(contenedor, contexto, { sku } = {}) {
  exigirInventario(contexto);
  const buscado = normalizarSku(sku ?? '');
  const producto = buscado ? await contenedor.repos.productos.obtener(buscado) : null;
  if (!producto) throw new ErrorNoEncontrado('M-GEN-09');
  const ahora = contenedor.reloj.ahora();
  await ejecutar(contenedor, async (repos) => {
    const todas = await repos.sucursales.listar();
    const manejables = sucursalesManejables(contexto, todas).map((s) => s.id);
    const actuales = await repos.existencias.listar({ sku: buscado });
    const { movimientos } = bajaDeProducto(actuales, manejables);
    for (const m of movimientos) await repos.existencias.fijar(buscado, m.sucursalId, m.talla, 0);
    await registrarDiferencias(repos, contexto, producto, movimientos, ahora);
    await repos.productos.actualizar(buscado, { actualizadoEn: ahora.toISOString() });
  });
  return { producto: await representarProducto(contenedor.repos, contexto, buscado) };
}
