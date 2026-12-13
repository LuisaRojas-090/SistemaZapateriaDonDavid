import { congelarProfundo, entero, fecha, id, texto } from './_comun.js';
import { normalizarSku } from './producto.js';

export const ESTADOS_TRASPASO = Object.freeze(['En tránsito', 'Recibido', 'Cancelado']);
export const COLORES_ESTADO_TRASPASO = Object.freeze({
  'En tránsito': 'ambar',
  Recibido: 'verde',
  Cancelado: 'rojo',
});

/**
 * Firma de una acción del traspaso (envío, recepción o cancelación).
 * @typedef {Object} FirmaTraspaso
 * @property {string} usuario
 * @property {string} nombre
 * @property {string} sucursalBase "Todas" para el admin
 * @property {string|null} fecha ISO
 */

/**
 * @typedef {Object} Traspaso
 * @property {string} folio T-000001
 * @property {number|string} origenId
 * @property {number|string} destinoId
 * @property {string} sku
 * @property {string} nombre
 * @property {number} talla
 * @property {number} pares
 * @property {string} nota
 * @property {number|string|null} paraUsuarioId
 * @property {'En tránsito'|'Recibido'|'Cancelado'} estado
 * @property {FirmaTraspaso|null} envio
 * @property {FirmaTraspaso|null} recepcion
 * @property {FirmaTraspaso|null} cancelacion
 */

export function normalizarFirma(datos) {
  if (!datos) return null;
  return {
    usuario: texto(datos.usuario),
    nombre: texto(datos.nombre),
    sucursalBase: texto(datos.sucursalBase),
    fecha: fecha(datos.fecha),
  };
}

/** @returns {Readonly<Traspaso>} */
export function normalizarTraspaso(datos = {}) {
  return congelarProfundo({
    folio: texto(datos.folio),
    origenId: id(datos.origenId),
    destinoId: id(datos.destinoId),
    sku: normalizarSku(datos.sku),
    nombre: texto(datos.nombre),
    talla: entero(datos.talla, 0),
    pares: entero(datos.pares, 0),
    nota: texto(datos.nota),
    paraUsuarioId: id(datos.paraUsuarioId),
    estado: ESTADOS_TRASPASO.includes(datos.estado) ? datos.estado : 'En tránsito',
    envio: normalizarFirma(datos.envio),
    recepcion: normalizarFirma(datos.recepcion),
    cancelacion: normalizarFirma(datos.cancelacion),
  });
}
