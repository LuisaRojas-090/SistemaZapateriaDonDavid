// Regla 6.18: folios consecutivos globales por tipo con 6 dígitos.

export const TIPOS_FOLIO = Object.freeze(['V', 'AP', 'T']);

/** `('V', 12)` → `V-000012`. */
export function formatearFolio(tipo, numero) {
  if (!TIPOS_FOLIO.includes(tipo)) throw new Error(`Tipo de folio desconocido: ${tipo}`);
  return `${tipo}-${String(numero).padStart(6, '0')}`;
}

/** Folio provisional de una venta sin conexión: `V-PEND-3`. */
export function folioProvisional(n) {
  return `V-PEND-${n}`;
}

export function esFolioProvisional(folio) {
  return /^V-PEND-\d+$/.test(String(folio));
}

export function esFolio(folio, tipo) {
  return new RegExp(`^${tipo}-\\d{6,}$`).test(String(folio));
}
