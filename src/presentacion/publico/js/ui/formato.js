// Formatos de pantalla en el navegador: reexporta el formato del dominio (una sola implementación).
//   dinero(1299) → "$1,299" · dinero(1299.5) → "$1,299.50"
//   fecha(iso) → "dd/mm/aaaa" · hora(iso) → "hh:mm" · fechaHora(iso) → "dd/mm/aaaa hh:mm"
//   pares(1) → "1 par" · pares(3) → "3 pares" · porcentaje(0.15) → "15%"
export { dinero, numero, fecha, hora, fechaHora, fechaArchivo, pares, normalizarBusqueda, contieneTexto } from '/js/dominio/reglas-negocio/formato.js';

/** 0.15 → "15%"; 15 → "15%" (acepta fracción o porcentaje). */
export function porcentaje(valor, decimales = 0) {
  const n = Number(valor);
  if (!Number.isFinite(n)) return '';
  const p = Math.abs(n) <= 1 ? n * 100 : n;
  return `${p.toFixed(decimales)}%`;
}
