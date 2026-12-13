// Reglas 6.9 y 6.13 aplicadas al catálogo público (P1, P2).
// Un "producto de catálogo" es el producto más sus existencias: { ...producto, existencias: Existencia[] }.
import { CANTIDAD_MAS_VENDIDOS, DIAS_MAS_VENDIDOS } from './configuracion.js';
import { aFecha } from './fechas.js';
import { contieneTexto, normalizarBusqueda } from './formato.js';
import { disponibleEnSucursalesActivas } from './inventario.js';

const DIA_MS = 24 * 60 * 60 * 1000;
const igual = (a, b) => normalizarBusqueda(a) === normalizarBusqueda(b);

export const ORDENES_CATALOGO = Object.freeze({
  vendidos: 'Más vendidos',
  'precio-asc': 'Precio menor a mayor',
  'precio-desc': 'Precio mayor a menor',
  nombre: 'Nombre A‑Z',
});
export const ORDEN_PREDETERMINADO = 'vendidos';

/**
 * Pares vendidos por SKU en un conjunto de ventas.
 * @returns {Map<string, number>}
 */
export function paresVendidosPorSku(ventas) {
  const mapa = new Map();
  for (const v of ventas) for (const p of v.partidas) mapa.set(p.sku, (mapa.get(p.sku) ?? 0) + p.pares);
  return mapa;
}

/**
 * 6.13 Los 3 modelos con más pares vendidos en los últimos 30 días (todas las sucursales);
 * si hay menos de 3 con ventas se completan con los marcados `masVendidoSemilla`.
 * @returns {object[]} productos, en orden de ranking
 */
export function masVendidos(ventas, productos, ahora, cantidad = CANTIDAD_MAS_VENDIDOS) {
  const desde = aFecha(ahora).getTime() - DIAS_MAS_VENDIDOS * DIA_MS;
  const recientes = ventas.filter((v) => {
    const t = aFecha(v.fecha).getTime();
    return t >= desde && t <= aFecha(ahora).getTime();
  });
  const vendidos = paresVendidosPorSku(recientes);
  const porSku = new Map(productos.map((p) => [p.sku, p]));
  const ranking = [...vendidos.entries()]
    .filter(([sku, pares]) => pares > 0 && porSku.has(sku))
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, cantidad)
    .map(([sku]) => porSku.get(sku));
  for (const p of productos) {
    if (ranking.length >= cantidad) break;
    if (p.masVendidoSemilla && !ranking.includes(p)) ranking.push(p);
  }
  return ranking;
}

const comoLista = (v) => (v === undefined || v === null || v === '' ? [] : Array.isArray(v) ? v : [v]);

/**
 * Filtros normalizados de F6 (ver reglas-campos/filtros-catalogo.js para leerlos de la URL).
 * @typedef {Object} FiltrosCatalogo
 * @property {string} [buscar]
 * @property {string[]} [cat] @property {string[]} [gen] @property {string[]} [mat] @property {string[]} [marca]
 * @property {number[]} [tal] @property {any[]} [suc]
 * @property {number|null} [min] @property {number|null} [max]
 * @property {boolean} [solo] @property {boolean} [top] @property {string} [ord]
 */

/**
 * P2 Filtra productos de catálogo.
 * @param {object[]} productos productos de catálogo ({ ...producto, existencias })
 * @param {FiltrosCatalogo} filtros
 * @param {{ sucursales: object[], masVendidos?: string[] }} contexto masVendidos = SKUs
 */
export function filtrarCatalogo(productos, filtros = {}, { sucursales = [], masVendidos: top = [] } = {}) {
  const activas = sucursales.filter((s) => s.activa).map((s) => String(s.id));
  const elegidas = comoLista(filtros.suc).map(String).filter((id) => activas.includes(id));
  const tallas = comoLista(filtros.tal).map(Number);
  let { min = null, max = null } = filtros;
  if (min !== null && max !== null && min > max) [min, max] = [max, min];

  return productos.filter((p) => {
    if (filtros.buscar && ![p.nombre, p.material, p.sku].some((campo) => contieneTexto(campo, filtros.buscar))) return false;
    for (const [filtro, campo] of [['cat', 'categoria'], ['gen', 'genero'], ['mat', 'material'], ['marca', 'marca']]) {
      const valores = comoLista(filtros[filtro]);
      if (valores.length && !valores.some((v) => igual(v, p[campo]))) return false;
    }
    if (min !== null && p.precio < min) return false;
    if (max !== null && p.precio > max) return false;
    if (filtros.top && !top.includes(p.sku)) return false;

    const existencias = (p.existencias ?? []).filter((e) => e.pares > 0);
    if (filtros.solo && !disponibleEnSucursalesActivas(p.existencias ?? [], sucursales)) return false;
    const donde = elegidas.length ? elegidas : activas;
    if (elegidas.length && !existencias.some((e) => elegidas.includes(String(e.sucursalId)))) return false;
    if (tallas.length && !existencias.some((e) => tallas.includes(e.talla) && donde.includes(String(e.sucursalId)))) return false;
    return true;
  });
}

/** P2 Orden: más vendidos (predeterminado), precio ascendente/descendente o nombre A‑Z. */
export function ordenarCatalogo(productos, orden = ORDEN_PREDETERMINADO, masVendidosSkus = []) {
  const porNombre = (a, b) => a.nombre.localeCompare(b.nombre, 'es-MX');
  const copia = [...productos];
  switch (orden) {
    case 'precio-asc':
      return copia.sort((a, b) => a.precio - b.precio || porNombre(a, b));
    case 'precio-desc':
      return copia.sort((a, b) => b.precio - a.precio || porNombre(a, b));
    case 'nombre':
      return copia.sort(porNombre);
    default: {
      const rango = (p) => {
        const i = masVendidosSkus.indexOf(p.sku);
        return i === -1 ? Infinity : i;
      };
      return copia.sort((a, b) => rango(a) - rango(b) || porNombre(a, b));
    }
  }
}

/** P1 "Sugerencias": modelos disponibles que no son más vendidos. */
export function sugerencias(productos, masVendidosSkus, sucursales, cantidad = 4) {
  return productos
    .filter((p) => !masVendidosSkus.includes(p.sku) && disponibleEnSucursalesActivas(p.existencias ?? [], sucursales))
    .slice(0, cantidad);
}

/**
 * GET /catalogo/filtros: opciones con conteo y rango de precios.
 * @returns {{ marcas, categorias, generos, materiales: {valor, conteo}[], tallas: number[], precioMin, precioMax }}
 */
export function opcionesDeFiltro(productos) {
  const contar = (campo) => {
    const mapa = new Map();
    for (const p of productos) if (p[campo]) mapa.set(p[campo], (mapa.get(p[campo]) ?? 0) + 1);
    return [...mapa.entries()].map(([valor, conteo]) => ({ valor, conteo })).sort((a, b) => a.valor.localeCompare(b.valor, 'es-MX'));
  };
  const precios = productos.map((p) => p.precio);
  return {
    marcas: contar('marca'),
    categorias: contar('categoria'),
    generos: contar('genero'),
    materiales: contar('material'),
    tallas: [...new Set(productos.flatMap((p) => p.tallas))].sort((a, b) => a - b),
    precioMin: precios.length ? Math.min(...precios) : 0,
    precioMax: precios.length ? Math.max(...precios) : 0,
  };
}
