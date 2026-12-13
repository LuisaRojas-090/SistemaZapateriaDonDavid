import { congelarProfundo, fecha, id, texto } from './_comun.js';

export const TIPOS_OPERACION = Object.freeze([
  'venta',
  'confirmacion',
  'anticipo',
  'entrega',
  'extension',
  'cancelacion',
]);
export const RESULTADOS_OPERACION = Object.freeze(['aplicada', 'rechazada']);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function esIdOperacionValido(valor) {
  return typeof valor === 'string' && UUID.test(valor);
}

/**
 * Registro de idempotencia: si el idOperacion ya existe se devuelve el resultado guardado.
 * @typedef {Object} OperacionSincronizada
 * @property {string} idOperacion UUID
 * @property {string} tipo
 * @property {number|string} usuarioId
 * @property {string|null} recibidaEn ISO
 * @property {'aplicada'|'rechazada'} resultado
 * @property {Object|null} detalle respuesta guardada ({ folio, … } o { error })
 */

/** @returns {Readonly<OperacionSincronizada>} */
export function normalizarOperacionSincronizada(datos = {}) {
  return congelarProfundo({
    idOperacion: texto(datos.idOperacion).toLowerCase(),
    tipo: texto(datos.tipo),
    usuarioId: id(datos.usuarioId),
    recibidaEn: fecha(datos.recibidaEn),
    resultado: RESULTADOS_OPERACION.includes(datos.resultado) ? datos.resultado : 'aplicada',
    detalle: datos.detalle === undefined || datos.detalle === null ? null : JSON.parse(JSON.stringify(datos.detalle)),
  });
}
