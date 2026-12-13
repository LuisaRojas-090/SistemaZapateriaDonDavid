import { congelarProfundo, dinero, entero, fecha, id, lista, texto, textoONull } from './_comun.js';
import { normalizarSku } from './producto.js';

export const FORMAS_PAGO = Object.freeze(['Efectivo', 'Tarjeta de débito', 'Tarjeta de crédito', 'Transferencia']);
export const FORMA_PAGO_PREDETERMINADA = 'Efectivo';
export const ORIGENES_VENTA = Object.freeze(['Mostrador', 'Apartado']);

/**
 * @typedef {Object} PartidaVenta
 * @property {string} sku
 * @property {string} nombre
 * @property {number} talla
 * @property {number} pares
 * @property {number} precioUnitario
 * @property {number} subtotal
 */

/**
 * @typedef {Object} Venta
 * @property {string} folio V-000001
 * @property {number|string} sucursalId
 * @property {number|string} usuarioId
 * @property {string} formaPago
 * @property {'Mostrador'|'Apartado'} origen
 * @property {string|null} apartadoFolio
 * @property {number} total
 * @property {string|null} fecha ISO
 * @property {PartidaVenta[]} partidas
 * @property {string|null} idOperacion UUID (sincronización)
 */

export function normalizarPartida(datos = {}) {
  const pares = entero(datos.pares, 0);
  const precioUnitario = dinero(datos.precioUnitario);
  return {
    sku: normalizarSku(datos.sku),
    nombre: texto(datos.nombre),
    talla: entero(datos.talla, 0),
    pares,
    precioUnitario,
    subtotal: datos.subtotal === undefined ? dinero(precioUnitario * pares) : dinero(datos.subtotal),
  };
}

/** @returns {Readonly<Venta>} */
export function normalizarVenta(datos = {}) {
  const partidas = lista(datos.partidas).map(normalizarPartida);
  return congelarProfundo({
    folio: texto(datos.folio),
    sucursalId: id(datos.sucursalId),
    usuarioId: id(datos.usuarioId),
    formaPago: FORMAS_PAGO.includes(datos.formaPago) ? datos.formaPago : FORMA_PAGO_PREDETERMINADA,
    origen: ORIGENES_VENTA.includes(datos.origen) ? datos.origen : 'Mostrador',
    apartadoFolio: textoONull(datos.apartadoFolio),
    total: datos.total === undefined ? dinero(partidas.reduce((s, p) => s + p.subtotal, 0)) : dinero(datos.total),
    fecha: fecha(datos.fecha),
    partidas,
    idOperacion: textoONull(datos.idOperacion),
  });
}
