// K2 · GET /api/v1/productos (api.md §4.3) y datos del formulario de edición.
import { normalizarSku } from '../../../dominio/entidades/producto.js';
import { ErrorNoEncontrado } from '../../../dominio/errores.js';
import { leerInventario } from '../../../dominio/reglas-campos/filtros-panel.js';
import { contieneTexto } from '../../../dominio/reglas-negocio/formato.js';
import { aProductoInventario, esVisible, exigirInventario, sucursalesManejables } from './_comun.js';

const unicos = (lista) => [...new Set(lista.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));

/**
 * Productos con pares en alguna sucursal visible, existencias por sucursal y talla, indicadores y las
 * sucursales manejables para F5. Filtros F14 opcionales (`buscar`, `categoria`).
 * @returns {Promise<{ productos: object[], indicadores: { productos: number, pares: number }, sucursales: object[],
 *   sugerencias: { marcas: string[], materiales: string[] } }>}
 */
export async function listarInventario(contenedor, contexto, filtros = {}) {
  exigirInventario(contexto);
  const { repos } = contenedor;
  const f = leerInventario(filtros);
  const [productos, existencias, sucursales] = await Promise.all([repos.productos.listar(), repos.existencias.listar(), repos.sucursales.listar()]);
  const porSku = new Map();
  for (const e of existencias) {
    if (!porSku.has(e.sku)) porSku.set(e.sku, []);
    porSku.get(e.sku).push(e);
  }
  const lista = productos
    .map((p) => aProductoInventario(p, porSku.get(p.sku) ?? [], sucursales, contexto))
    .filter((p) => p.existencias.length > 0);
  const filtrados = lista.filter(
    (p) =>
      (!f.categoria || p.categoria === f.categoria) &&
      (!f.buscar || contieneTexto(p.sku, f.buscar) || contieneTexto(p.nombre, f.buscar) || contieneTexto(p.marca, f.buscar)),
  );
  const pares = filtrados.reduce((s, p) => s + p.existencias.reduce((t, b) => t + b.pares, 0), 0);
  return {
    productos: filtrados,
    indicadores: { productos: filtrados.length, pares },
    sucursales: sucursalesManejables(contexto, sucursales),
    sugerencias: { marcas: unicos(productos.map((p) => p.marca)), materiales: unicos(productos.map((p) => p.material)) },
  };
}

/**
 * Datos del formulario de edición: solo sucursales manejables.
 * marcadas = manejables donde el producto tiene pares; filas = unión de tallas con pares en esas sucursales,
 * con la cantidad de cada sucursal (vacío si 0).
 * @returns {Promise<{ producto: object, sucursales: object[], marcadas: any[], filas: { talla: number, pares: Record<string, number|''> }[] }>}
 */
export async function obtenerProductoParaEditar(contenedor, contexto, { sku } = {}) {
  exigirInventario(contexto);
  const { repos } = contenedor;
  const buscado = normalizarSku(sku ?? '');
  const producto = buscado ? await repos.productos.obtener(buscado) : null;
  if (!producto) throw new ErrorNoEncontrado('M-GEN-09');
  const [existencias, todas] = await Promise.all([repos.existencias.listar({ sku: buscado }), repos.sucursales.listar()]);
  const sucursales = sucursalesManejables(contexto, todas);
  const conPares = existencias.filter((e) => e.pares > 0 && sucursales.some((s) => String(s.id) === String(e.sucursalId)));
  const marcadas = sucursales.filter((s) => conPares.some((e) => String(e.sucursalId) === String(s.id))).map((s) => s.id);
  const tallas = [...new Set(conPares.map((e) => e.talla))].sort((a, b) => a - b);
  const filas = tallas.map((talla) => ({
    talla,
    pares: Object.fromEntries(
      marcadas.map((id) => {
        const n = conPares.find((e) => String(e.sucursalId) === String(id) && e.talla === talla)?.pares ?? 0;
        return [String(id), n > 0 ? n : ''];
      }),
    ),
  }));
  return {
    producto: aProductoInventario(producto, existencias.filter((e) => esVisible(contexto, e.sucursalId)), todas, contexto),
    sucursales,
    marcadas,
    filas,
  };
}
