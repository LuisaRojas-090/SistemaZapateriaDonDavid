// K1 · GET /api/v1/informes/reporte?periodo=hoy|7|30|todo (api.md §4.8) y su CSV.
import { ROLES_PERSONAL } from '../../../dominio/entidades/usuario.js';
import { fechaHora } from '../../../dominio/reglas-negocio/formato.js';
import { aVenta } from '../punto-de-venta/_comun.js';
import { SIN_LIMITE, alcanceDe, exigirInformes, resolverPeriodo, sucursalesDelFiltro } from './_comun.js';

export const TOP_REPORTE = 10;

/** "<periodo> · <sucursal o Todas las sucursales> · generado <fecha y hora>" (§8.2 K1). */
export function lineaInformativa({ etiqueta, alcance, generado }) {
  return `${etiqueta} · ${alcance} · generado ${fechaHora(generado)}`;
}

/**
 * Reporte de ventas y más vendidos.
 * @param {object} contenedor
 * @param {object} contexto req.contexto
 * @param {string} [periodo] F12: 'hoy' (por omisión) | '7' | '30' | 'todo'; otro valor → 'hoy'
 * @param {Date|string} [ahora]
 * @param {{ limite?: number }} [opciones] `limite` del ranking (10 en pantalla; SIN_LIMITE en el CSV)
 * @returns {Promise<{ periodo, etiqueta, alcance, generado, linea, desde, hasta,
 *   totales: { vendido, tickets, pares }, ranking: object[], ventas: object[] }>}
 */
export async function consultarReporte(contenedor, contexto, periodo, ahora, { limite = TOP_REPORTE } = {}) {
  exigirInformes(contexto);
  const momento = new Date(ahora ?? contenedor.reloj.ahora());
  const rango = resolverPeriodo(periodo, momento);
  const filtro = { desde: rango.desde, hasta: rango.hasta, sucursalIds: sucursalesDelFiltro(contexto) };
  const { repos } = contenedor;

  const [totales, ranking, ventas, sucursales, usuarios] = await Promise.all([
    repos.informes.totalesVentas(filtro),
    repos.informes.rankingProductos({ ...filtro, limite }),
    repos.ventas.listar(filtro),
    repos.sucursales.listar(),
    repos.usuarios.listar({ roles: [...ROLES_PERSONAL] }),
  ]);

  const alcance = alcanceDe(contexto);
  const generado = momento.toISOString();
  return {
    periodo: rango.periodo,
    etiqueta: rango.etiqueta,
    alcance,
    generado,
    linea: lineaInformativa({ etiqueta: rango.etiqueta, alcance, generado }),
    desde: rango.desde,
    hasta: rango.hasta,
    totales,
    ranking,
    ventas: ventas.map((v) => aVenta(v, { sucursales, usuarios })),
  };
}

/** Ranking completo para el CSV (no solo el top 10). */
export function consultarReporteCompleto(contenedor, contexto, periodo, ahora) {
  return consultarReporte(contenedor, contexto, periodo, ahora, { limite: SIN_LIMITE });
}
