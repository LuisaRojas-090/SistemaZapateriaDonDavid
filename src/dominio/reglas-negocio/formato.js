// Formatos de pantalla (es-MX): dinero, fechas y textos de búsqueda.
import { ZONA_HORARIA } from './configuracion.js';

const enteros = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 0 });
const decimales = new Intl.NumberFormat('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Redondea a centavos evitando errores de coma flotante. */
export function redondearDinero(valor) {
  const n = Number(valor);
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Math.sign(n) * Number.EPSILON) * 100) / 100;
}

/** `1299` → `1,299`; `1299.5` → `1,299.50`. */
export function numero(valor) {
  const n = redondearDinero(valor);
  return Number.isInteger(n) ? enteros.format(n) : decimales.format(n);
}

/** `1299` → `$1,299`; `1299.5` → `$1,299.50`; negativos `-$10`. */
export function dinero(valor) {
  const n = redondearDinero(valor);
  return (n < 0 ? '-$' : '$') + numero(Math.abs(n));
}

function partes(fechaISO, opciones) {
  const d = fechaISO instanceof Date ? fechaISO : new Date(fechaISO);
  if (Number.isNaN(d.getTime())) return null;
  const formato = new Intl.DateTimeFormat('es-MX', { timeZone: ZONA_HORARIA, hourCycle: 'h23', ...opciones });
  return Object.fromEntries(formato.formatToParts(d).map((p) => [p.type, p.value]));
}

/** `dd/mm/aaaa` en la zona de la operación. Cadena vacía si la fecha no es válida. */
export function fecha(fechaISO) {
  const p = partes(fechaISO, { day: '2-digit', month: '2-digit', year: 'numeric' });
  return p ? `${p.day}/${p.month}/${p.year}` : '';
}

/** `hh:mm` (24 h). */
export function hora(fechaISO) {
  const p = partes(fechaISO, { hour: '2-digit', minute: '2-digit' });
  return p ? `${p.hour}:${p.minute}` : '';
}

/** `dd/mm/aaaa hh:mm`. */
export function fechaHora(fechaISO) {
  const f = fecha(fechaISO);
  return f ? `${f} ${hora(fechaISO)}` : '';
}

/** `AAAA-MM-DD` local (para nombres de archivo como `reporte-ventas-AAAA-MM-DD.csv`). */
export function fechaArchivo(fechaISO) {
  const p = partes(fechaISO, { day: '2-digit', month: '2-digit', year: 'numeric' });
  return p ? `${p.year}-${p.month}-${p.day}` : '';
}

/** `1 par` / `3 pares`. */
export function pares(n) {
  return `${n} ${Number(n) === 1 ? 'par' : 'pares'}`;
}

/** Minúsculas y sin acentos, para buscar sin distinguir mayúsculas ni acentos. */
export function normalizarBusqueda(texto) {
  return String(texto ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

/** ¿`texto` contiene `buscado` sin distinguir mayúsculas ni acentos? */
export function contieneTexto(texto, buscado) {
  const b = normalizarBusqueda(buscado);
  return b === '' || normalizarBusqueda(texto).includes(b);
}
