// Conversores compartidos por los normalizadores de entidades.
// Convención: textos opcionales → '' · ids, fechas y números opcionales → null.
import { redondearDinero } from '../reglas-negocio/formato.js';

export function texto(valor, porOmision = '') {
  if (valor === undefined || valor === null) return porOmision;
  return String(valor).trim();
}

export function textoONull(valor) {
  const t = texto(valor);
  return t === '' ? null : t;
}

export function entero(valor, porOmision = 0) {
  if (valor === undefined || valor === null || valor === '') return porOmision;
  const n = Number(valor);
  return Number.isFinite(n) ? Math.trunc(n) : porOmision;
}

export function enteroONull(valor) {
  return entero(valor, null);
}

/** Identificador: entero si lo parece, si no texto; null si viene vacío. */
export function id(valor) {
  if (valor === undefined || valor === null || valor === '') return null;
  const n = Number(valor);
  return Number.isInteger(n) ? n : String(valor).trim();
}

export function dinero(valor, porOmision = 0) {
  if (valor === undefined || valor === null || valor === '') return porOmision;
  const n = Number(valor);
  return Number.isFinite(n) ? redondearDinero(n) : porOmision;
}

export function booleano(valor, porOmision = false) {
  if (valor === undefined || valor === null || valor === '') return porOmision;
  if (typeof valor === 'boolean') return valor;
  if (typeof valor === 'number') return valor !== 0;
  return ['true', '1', 'on', 'si', 'sí'].includes(String(valor).trim().toLowerCase());
}

/** ISO 8601 UTC o null. */
export function fecha(valor, porOmision = null) {
  if (valor === undefined || valor === null || valor === '') return porOmision;
  const d = valor instanceof Date ? valor : new Date(valor);
  return Number.isNaN(d.getTime()) ? porOmision : d.toISOString();
}

export function digitos(valor) {
  return texto(valor).replace(/\D/g, '');
}

export function lista(valor) {
  if (valor === undefined || valor === null || valor === '') return [];
  return Array.isArray(valor) ? valor : [valor];
}

export function congelarProfundo(objeto) {
  if (objeto && typeof objeto === 'object' && !Object.isFrozen(objeto)) {
    Object.freeze(objeto);
    for (const valor of Object.values(objeto)) congelarProfundo(valor);
  }
  return objeto;
}
