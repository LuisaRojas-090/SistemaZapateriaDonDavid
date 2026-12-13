import { congelarProfundo, entero, id } from './_comun.js';
import { normalizarSku } from './producto.js';

/**
 * Clave: (sku, sucursalId, talla). Una fila con 0 pares conserva la talla en el modelo.
 * @typedef {Object} Existencia
 * @property {string} sku
 * @property {number|string} sucursalId
 * @property {number} talla 18–35
 * @property {number} pares ≥ 0
 */

/** @returns {Readonly<Existencia>} */
export function normalizarExistencia(datos = {}) {
  return congelarProfundo({
    sku: normalizarSku(datos.sku),
    sucursalId: id(datos.sucursalId),
    talla: entero(datos.talla, 0),
    pares: Math.max(entero(datos.pares, 0), 0),
  });
}

export function claveExistencia(sku, sucursalId, talla) {
  return `${normalizarSku(sku)}|${id(sucursalId)}|${entero(talla, 0)}`;
}
