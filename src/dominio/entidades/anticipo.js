import { congelarProfundo, dinero, fecha, id, texto } from './_comun.js';
import { FORMAS_PAGO, FORMA_PAGO_PREDETERMINADA } from './venta.js';

/**
 * Ingreso de caja de un apartado. Entra en el corte de caja con concepto "Anticipo".
 * @typedef {Object} Anticipo
 * @property {number|string} id
 * @property {string} apartadoFolio
 * @property {number|string} sucursalId
 * @property {number|string} usuarioId
 * @property {number} monto
 * @property {string} formaPago
 * @property {string|null} fecha ISO
 */

/** @returns {Readonly<Anticipo>} */
export function normalizarAnticipo(datos = {}) {
  return congelarProfundo({
    id: id(datos.id),
    apartadoFolio: texto(datos.apartadoFolio),
    sucursalId: id(datos.sucursalId),
    usuarioId: id(datos.usuarioId),
    monto: dinero(datos.monto),
    formaPago: FORMAS_PAGO.includes(datos.formaPago) ? datos.formaPago : FORMA_PAGO_PREDETERMINADA,
    fecha: fecha(datos.fecha),
  });
}
