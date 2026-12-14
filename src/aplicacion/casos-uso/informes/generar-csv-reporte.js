// K1 · GET /api/v1/informes/reporte.csv (api.md §4.8, §8.2 K1): UTF-8 con BOM, separador coma, comillas dobles
// (escapadas duplicándolas) y saltos \r\n, para que Excel lo abra directo con acentos ("Fútbol", "Botín").
import { fechaArchivo, fechaHora } from '../../../dominio/reglas-negocio/formato.js';
import { consultarReporteCompleto } from './consultar-reporte.js';

export const BOM = '﻿';
export const TITULO_CSV = 'Zapatería Don David — Reporte de ventas';

/**
 * Una celda CSV. Los números van sin comillas (Excel los suma); el texto, entre comillas dobles.
 * Un texto que empieza con = + - @ (o tabulador/retorno) se antepone con ' para que Excel no lo
 * ejecute como fórmula (inyección CSV): los nombres de modelo los escribe el personal.
 */
export function celdaCsv(valor) {
  if (valor === null || valor === undefined) return '';
  if (typeof valor === 'number') return Number.isFinite(valor) ? String(valor) : '';
  let texto = String(valor);
  if (/^[=+\-@\t\r]/.test(texto)) texto = `'${texto}`;
  return `"${texto.replace(/"/g, '""')}"`;
}

export const filaCsv = (celdas) => celdas.map(celdaCsv).join(',');

/**
 * Texto CSV del reporte (sin BOM) a partir del resultado de `consultarReporte` con el ranking completo.
 * Secciones: encabezado (título, periodo, sucursal, generado, totales) · "MÁS VENDIDOS" · "VENTAS DEL PERIODO"
 * (una fila por partida).
 */
export function armarCsv(reporte) {
  const filas = [
    [TITULO_CSV],
    ['Periodo', reporte.etiqueta],
    ['Sucursal', reporte.alcance],
    ['Generado', fechaHora(reporte.generado)],
    ['Vendido', reporte.totales.vendido],
    ['Tickets', reporte.totales.tickets],
    ['Pares', reporte.totales.pares],
    [],
    ['MÁS VENDIDOS'],
    ['Posición', 'SKU', 'Modelo', 'Marca', 'Pares', 'Importe'],
    ...reporte.ranking.map((r) => [r.posicion, r.sku, r.nombre, r.marca, r.pares, r.importe]),
    [],
    ['VENTAS DEL PERIODO'],
    ['Folio', 'Fecha', 'Sucursal', 'SKU', 'Artículo', 'Talla', 'Cantidad', 'Subtotal', 'Forma de pago', 'Registró'],
    ...reporte.ventas.flatMap((v) =>
      v.partidas.map((p) => [v.folio, fechaHora(v.fecha), v.sucursal, p.sku, p.nombre, p.talla, p.pares, p.subtotal, v.formaPago, v.registro]),
    ),
  ];
  return filas.map(filaCsv).join('\r\n') + '\r\n';
}

/**
 * @param {object} contenedor
 * @param {object} contexto req.contexto
 * @param {string} [periodo]
 * @param {Date|string} [ahora]
 * @returns {Promise<{ nombreArchivo: string, contenido: string, periodo: string }>} `contenido` empieza con el BOM
 */
export async function generarCsvReporte(contenedor, contexto, periodo, ahora) {
  const reporte = await consultarReporteCompleto(contenedor, contexto, periodo, ahora);
  return {
    nombreArchivo: `reporte-ventas-${fechaArchivo(reporte.generado)}.csv`,
    contenido: BOM + armarCsv(reporte),
    periodo: reporte.periodo,
  };
}
