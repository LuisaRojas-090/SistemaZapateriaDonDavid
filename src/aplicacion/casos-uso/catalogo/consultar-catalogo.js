// P2 / GET /api/v1/catalogo/productos (api.md §4.2). Público: no exige permiso.
import { filtrarCatalogo, ordenarCatalogo } from '../../../dominio/reglas-negocio/catalogo.js';
import { leer as leerFiltros } from '../../../dominio/reglas-campos/filtros-catalogo.js';
import { aProductoCatalogo, cargarDatosPublicos, existenciasPorSku, resolverSucursalesActivas } from './_comun.js';

export const POR_PAGINA = 24;

/** `pagina` de la URL: entero ≥ 1; cualquier otro valor → 1 (los valores inválidos se ignoran). */
function leerPagina(valor) {
  const n = Number(Array.isArray(valor) ? valor[0] : valor);
  return Number.isInteger(n) && n >= 1 ? n : 1;
}

/**
 * @param {import('../../puertos/index.js').Contenedor} contenedor
 * @param {object} _contexto req.contexto (no se usa: es público)
 * @param {object|URLSearchParams} consulta query F6 (`buscar, cat, gen, mat, marca, tal, suc, min, max, solo, top, ord`) + `pagina`.
 *   `suc` acepta ids o nombres de sucursal; las inactivas o inexistentes se ignoran.
 * @param {{ porPagina?: number }} [opciones] solo para la página P2 (todos los modelos en una página)
 * @returns {Promise<{ productos: object[], total: number, totalModelos: number, pagina: number, porPagina: number, paginas: number, masVendidos: string[] }>}
 */
export async function consultarCatalogo(contenedor, _contexto, consulta = {}, { porPagina = POR_PAGINA } = {}) {
  const datos = await cargarDatosPublicos(contenedor);
  const filtros = leerFiltros(consulta);
  const sucursalesFiltradas = resolverSucursalesActivas(datos.activas, filtros.suc);

  const porSku = existenciasPorSku(datos.existencias);
  const conExistencias = datos.productos.map((p) => ({ producto: p, existencias: porSku.get(p.sku) ?? [] }));
  const filtrables = conExistencias.map(({ producto, existencias }) => ({ ...producto, existencias }));
  const filtrados = filtrarCatalogo(
    filtrables,
    { ...filtros, suc: sucursalesFiltradas.map((s) => s.id) },
    { sucursales: datos.sucursales, masVendidos: datos.masVendidos },
  );
  const ordenados = ordenarCatalogo(filtrados, filtros.ord, datos.masVendidos);

  const total = ordenados.length;
  const tamano = Number.isFinite(porPagina) && porPagina > 0 ? porPagina : Math.max(total, 1);
  const paginas = Math.max(1, Math.ceil(total / tamano));
  const pagina = Math.min(leerPagina(consulta.pagina ?? (typeof consulta.get === 'function' ? consulta.get('pagina') : undefined)), paginas);
  const pedazo = ordenados.slice((pagina - 1) * tamano, pagina * tamano);

  return {
    productos: pedazo.map((p) => aProductoCatalogo(datos.productos.find((x) => x.sku === p.sku), p.existencias, datos.activas, datos.masVendidos)),
    total,
    totalModelos: datos.productos.length,
    pagina,
    porPagina: tamano,
    paginas,
    masVendidos: datos.masVendidos,
  };
}
