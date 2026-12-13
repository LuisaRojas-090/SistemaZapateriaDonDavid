// P4 · POST /api/v1/apartados (api.md §4.6). Solo clientes no bloqueados.
// No separa pares: solo verifica que la existencia alcance (6.3 separa al recibir el anticipo).
import { anticipoSugerido, buscarDuplicado, entradaHistorial, fechaLimite, totalApartado } from '../../../dominio/reglas-negocio/apartados.js';
import { sucursalesConExistencia } from '../../../dominio/reglas-negocio/inventario.js';
import { normalizarSku } from '../../../dominio/entidades/producto.js';
import { ErrorConflicto, ErrorNoEncontrado, ErrorSinPermiso, ErrorValidacion } from '../../../dominio/errores.js';
import * as F4 from '../../../dominio/reglas-campos/apartar.js';
import { ejecutar } from '../../comun/unidad-de-trabajo.js';
import { siguienteFolio } from '../../comun/folios.js';
import { consultarDetalle } from '../catalogo/consultar-detalle.js';
import { ACCIONES_HISTORIAL, MOTIVOS_APARTADO, aApartado, cargarAuxiliares, movimientoApartado } from './_comun.js';
import { revisarVencimientos } from './revisar-vencimientos.js';

/** F4 usa el campo `sucursal`; la API recibe `sucursalId`. */
function camposApi(campos) {
  const r = { ...campos };
  if (r.sucursal !== undefined) {
    r.sucursalId = r.sucursal;
    delete r.sucursal;
  }
  return r;
}

/** Estado de bloqueo actual del cliente (después de revisar vencimientos). */
export async function estadoCliente(contenedor, contexto) {
  if (contexto?.rol !== 'cliente' || !contexto.usuario) return null;
  await revisarVencimientos(contenedor);
  const cliente = await contenedor.repos.clientes.obtener(contexto.usuario.id);
  return { bloqueado: Boolean(cliente?.bloqueado), motivoBloqueo: cliente?.motivoBloqueo ?? '' };
}

/**
 * Datos de la página P4 (`/apartar/:sku`): modelo con sus sucursales activas con existencia, WhatsApp de
 * cada sucursal y el estado del cliente. No exige sesión (la página pinta las tarjetas de guardia).
 * @returns {Promise<{ producto: object|null, anticipoSugerido: number, sucursales: object[], cliente: object|null }>}
 */
export async function consultarApartar(contenedor, contexto, { sku } = {}) {
  let detalle;
  try {
    detalle = await consultarDetalle(contenedor, contexto, { sku });
  } catch (error) {
    if (error instanceof ErrorNoEncontrado) return { producto: null, anticipoSugerido: 0, sucursales: [], cliente: await estadoCliente(contenedor, contexto) };
    throw error;
  }
  const todas = await contenedor.repos.sucursales.listar();
  const sucursales = detalle.producto.sucursales.map((s) => ({
    ...s,
    whatsapp: todas.find((x) => String(x.id) === String(s.sucursalId))?.whatsapp ?? '',
  }));
  return { producto: detalle.producto, anticipoSugerido: detalle.anticipoSugerido, sucursales, cliente: await estadoCliente(contenedor, contexto) };
}

/**
 * @param {import('../../puertos/index.js').Contenedor} contenedor
 * @param {object} contexto req.contexto (cliente)
 * @param {{ sku, sucursalId, talla, pares }} datos F4
 * @returns {Promise<{ apartado: object, duplicado: boolean }>}
 */
export async function solicitarApartado(contenedor, contexto, datos = {}) {
  if (!contexto?.usuario) throw new ErrorSinPermiso('M-PERM-01');
  if (contexto.rol !== 'cliente') throw new ErrorSinPermiso('M-PERM-01', { rol: contexto.rol });

  // 6.6/6.7 antes de decidir si está bloqueado.
  await revisarVencimientos(contenedor);
  const { repos, reloj } = contenedor;
  const cliente = await repos.clientes.obtener(contexto.usuario.id);
  if (!cliente || cliente.bloqueado) throw new ErrorSinPermiso('M-AP-06', { motivo: cliente?.motivoBloqueo ?? '' });

  const sku = normalizarSku(datos.sku ?? '');
  const producto = sku ? await repos.productos.obtener(sku) : null;
  if (!producto) throw new ErrorNoEncontrado('M-AP-01');

  const [sucursales, existencias] = await Promise.all([repos.sucursales.listar(), repos.existencias.listar({ sku, conPares: true })]);
  if (sucursalesConExistencia(existencias, sucursales).length === 0) throw new ErrorConflicto('M-AP-02');

  const v = F4.validar({ sucursal: datos.sucursalId, talla: datos.talla, pares: datos.pares }, { sucursales, existencias });
  if (!v.valido) throw new ErrorValidacion(camposApi(v.campos));
  const { sucursal: sucursalId, talla, pares } = v.valores;

  const ahora = reloj.ahora();
  const resultado = await ejecutar(contenedor, async (r) => {
    // 6.8 duplicado: dentro de la unidad para que dos envíos seguidos no creen dos folios.
    const delCliente = await r.apartados.listar({ clienteId: contexto.usuario.id });
    const existente = buscarDuplicado(delCliente, { sku, talla, sucursalId });
    if (existente) return { folio: existente.folio, duplicado: true };

    // Revalida la existencia dentro de la unidad (sin descontar).
    const fila = await r.existencias.obtener(sku, sucursalId, talla);
    if (!fila || fila.pares < pares) {
      const s = sucursales.find((x) => String(x.id) === String(sucursalId));
      throw new ErrorValidacion({ pares: `No hay existencia suficiente de esa talla en ${s?.nombre ?? ''}.` });
    }

    const folio = await siguienteFolio(r, 'AP');
    const apartado = await r.apartados.crear({
      folio,
      clienteId: contexto.usuario.id,
      sku,
      nombre: producto.nombre,
      talla,
      pares,
      sucursalId,
      total: totalApartado(producto.precio, pares),
      anticipoSugerido: anticipoSugerido(producto.precio, pares),
      anticipoPagado: 0,
      estado: 'Registrada',
      fechaSolicitud: ahora.toISOString(),
      fechaLimite: fechaLimite(ahora),
      extendido: false,
      paresSeparados: false,
      cuentaIncumplimiento: false,
      ventaFolio: null,
      historial: [entradaHistorial(ahora, contexto.usuario.usuario, ACCIONES_HISTORIAL.solicitud)],
    });
    await movimientoApartado(r, contexto.usuario, apartado, MOTIVOS_APARTADO.solicitud(folio, contexto.usuario.usuario), { fecha: ahora });
    return { folio, duplicado: false };
  });

  const apartado = await repos.apartados.obtener(resultado.folio);
  const aux = await cargarAuxiliares(repos);
  return { apartado: aApartado(apartado, { ...aux, rol: 'cliente', ahora }), duplicado: resultado.duplicado };
}
