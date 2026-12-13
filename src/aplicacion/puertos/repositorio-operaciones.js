/**
 * @module RepositorioOperaciones
 * Registro de idempotencia de operaciones con `idOperacion` (sincronización, §12).
 *
 * @typedef {import('../../dominio/entidades/operacion-sincronizada.js').OperacionSincronizada} OperacionSincronizada
 *
 * @callback ObtenerOperacion
 * @param {string} idOperacion
 * @returns {Promise<OperacionSincronizada|null>}
 *
 * @callback RegistrarOperacion
 * @param {OperacionSincronizada} operacion
 * @returns {Promise<OperacionSincronizada>}
 * @throws {ErrorConflicto} si el idOperacion ya existe (no se sobrescribe)
 *
 * @typedef {Object} RepositorioOperaciones
 * @property {ObtenerOperacion} obtener
 * @property {RegistrarOperacion} registrar
 */
export const METODOS = Object.freeze(['obtener', 'registrar']);
