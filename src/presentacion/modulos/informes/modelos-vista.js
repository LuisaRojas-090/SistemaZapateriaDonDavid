// Modelo de vista de K1 Informes (agente 12). Funciones puras: pruebas/unitarias/informes/vistas.test.js.
import { puedeVerPantalla } from '../../../dominio/permisos.js';

export { jsonSeguro } from '../apartados/modelos-vista.js';

/** Textos literales de K1 (§8.2 y definición del agente 12) y los propios de la pantalla. */
export const TEXTOS_K1 = Object.freeze({
  titulo: 'Informes',
  subtitulo: 'Resumen de hoy · {alcance}',
  accesos: 'Accesos directos',
  nuevaVenta: 'Nueva venta',
  apartadosPendientes: 'Apartados pendientes ({n})',
  traspasosPorRecibir: 'Traspasos por recibir ({n})',
  agregarProducto: 'Agregar producto',
  indicadores: 'Indicadores de hoy',
  dineroVendidoHoy: 'Dinero vendido hoy',
  productosEnApartado: 'Productos en apartado',
  alertasStockCritico: 'Alertas stock crítico',
  pzas: '{n} pzas',
  notaDinero: 'Ventas del día (sin anticipos)',
  notaApartado: 'Confirmados y con anticipo, no vencidos',
  notaStock: 'Modelo y sucursal con 1 a 3 pares',
  top3: 'Top 3 más vendidos',
  top3Nota: 'Pares vendidos en todo el historial',
  top3Vacio: 'Aún no hay ventas registradas. Se llenará al cobrar en Ventas o al recoger un apartado.',
  corte: 'Corte de caja del día',
  corteNota: 'Incluye las ventas y los anticipos recibidos hoy.',
  corteVacio: 'Sin ventas hoy.',
  totalDelDia: 'Total del día',
  ventasHoy: 'Ventas realizadas hoy',
  ventasHoyVacio: 'Sin ventas hoy.',
  stockCritico: 'Productos con stock crítico (≤ 3 pares)',
  stockVacio: 'Sin alertas de stock crítico.',
  reporte: 'Reporte de ventas y más vendidos',
  ver: 'Ver reporte',
  vendido: 'Vendido',
  tickets: 'Tickets',
  pares: 'Pares',
  ranking: 'Más vendidos del periodo (top 10)',
  rankingVacio: 'Sin ventas en este periodo.',
  rankingVacioTexto: 'Elige otro periodo o registra una venta en Punto de venta.',
  csv: 'Excel (CSV)',
  pdf: 'PDF',
  notaExportar: 'Excel (CSV): se abre directamente en Excel con las ventas del periodo y el ranking. PDF: se abre el cuadro de impresión; elige “Guardar como PDF”.',
  encabezadoImpresion: 'Zapatería Don David — Reporte de ventas',
  cargandoReporte: 'Cargando reporte…',
});

/** Sustituye {clave} por su valor (mismo algoritmo que /js/informes/informes.js). */
export function rellenar(plantilla, datos) {
  return plantilla.replace(/\{(\w+)\}/g, (_, c) => String(datos[c] ?? ''));
}

/**
 * Accesos directos de K1 según las pantallas del rol (admin y encargado tienen las cuatro).
 * @returns {{ clave, texto, href, icono, variante }[]}
 */
export function accesosDirectos(rol, { apartadosPendientes = 0, traspasosPorRecibir = 0 } = {}) {
  const t = TEXTOS_K1;
  return [
    { pantalla: 'punto-de-venta', clave: 'nueva-venta', texto: t.nuevaVenta, href: '/panel/punto-de-venta', icono: 'point_of_sale', variante: 'primario' },
    { pantalla: 'apartados', clave: 'apartados', texto: rellenar(t.apartadosPendientes, { n: apartadosPendientes }), href: '/panel/apartados', icono: 'bookmark_added', variante: 'secundario' },
    { pantalla: 'traspasos', clave: 'traspasos', texto: rellenar(t.traspasosPorRecibir, { n: traspasosPorRecibir }), href: '/panel/traspasos', icono: 'local_shipping', variante: 'secundario' },
    { pantalla: 'inventario', clave: 'agregar-producto', texto: t.agregarProducto, href: '/panel/inventario?nuevo=1', icono: 'add_box', variante: 'secundario' },
  ]
    .filter((a) => puedeVerPantalla(rol, a.pantalla))
    .map(({ pantalla, ...a }) => a);
}

/** Filas de la tabla del corte con la columna combinada "Concepto · Forma de pago". */
export function filasCorte(corte) {
  return corte.filas.map((f) => ({ ...f, conceptoFormaPago: `${f.concepto} · ${f.formaPago}` }));
}

/** Filas de "Ventas realizadas hoy" con "Artículo / Talla". */
export function filasVentasHoy(ventasHoy) {
  return ventasHoy.map((v) => ({ ...v, articuloTalla: `${v.articulo} · talla ${v.talla}` }));
}

/** Filas de stock crítico con "Modelo / Marca". */
export function filasStockCritico(stock) {
  return stock.map((s) => ({ ...s, modeloMarca: s.marca ? `${s.nombre} · ${s.marca}` : s.nombre }));
}

/** Filas del ranking con "Modelo / Marca". */
export function filasRanking(ranking) {
  return ranking.map((r) => ({ ...r, modeloMarca: r.marca ? `${r.nombre} · ${r.marca}` : r.nombre }));
}

/** URL de descarga del CSV para un periodo. */
export const urlCsv = (periodo) => `/api/v1/informes/reporte.csv?periodo=${encodeURIComponent(periodo)}`;

/** Datos de la página (los usa la vista EJS y se incrustan para /js/informes/informes.js). */
export function vistaInformes({ resumen, reporte, contexto }) {
  return {
    rol: contexto?.rol ?? null,
    resumen,
    accesos: accesosDirectos(contexto?.rol, resumen.accesos),
    reporte: { ...reporte, urlCsv: urlCsv(reporte.periodo) },
  };
}

/** Lo que se incrusta para el JS: solo el reporte (sin la lista de ventas, que no se pinta) y los textos. */
export function datosCliente(vista) {
  const { ventas, ...reporte } = vista.reporte;
  return { reporte, textos: { ...TEXTOS_K1 } };
}
