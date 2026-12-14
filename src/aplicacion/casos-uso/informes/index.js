// Casos de uso de Informes (agente 12). Firma: (contenedor, contexto, …, ahora?). Solo consultas.
export { consultarResumen, ESTADOS_PENDIENTES } from './consultar-resumen.js';
export { consultarReporte, consultarReporteCompleto, lineaInformativa, TOP_REPORTE } from './consultar-reporte.js';
export { generarCsvReporte, armarCsv, celdaCsv, BOM, TITULO_CSV } from './generar-csv-reporte.js';
export { alcanceDe, resolverPeriodo, SIN_LIMITE, TODAS_LAS_SUCURSALES } from './_comun.js';
