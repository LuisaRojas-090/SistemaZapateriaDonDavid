// Casos de uso del catálogo público (agente 06). Firma: (contenedor, contexto, datos).
// Las páginas (modulos/catalogo/rutas.js) y la API (modulos/catalogo/api.js) usan los mismos (api.md §5).
export { consultarPortada } from './consultar-portada.js';
export { consultarCatalogo, POR_PAGINA } from './consultar-catalogo.js';
export { consultarFiltros } from './consultar-filtros.js';
export { consultarDetalle, TEXTO_MODELO_NO_ENCONTRADO } from './consultar-detalle.js';
export { resolverSucursal } from './_comun.js';
