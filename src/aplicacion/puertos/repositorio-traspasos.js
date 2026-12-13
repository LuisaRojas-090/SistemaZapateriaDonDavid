/**
 * @module RepositorioTraspasos
 *
 * @typedef {import('../../dominio/entidades/traspaso.js').Traspaso} Traspaso
 *
 * @callback CrearTraspaso
 * @param {Traspaso} traspaso con folio ya asignado
 * @returns {Promise<Traspaso>}
 * @throws {ErrorConflicto} si el folio ya existe
 *
 * @callback ObtenerTraspaso
 * @param {string} folio
 * @returns {Promise<Traspaso|null>}
 *
 * @callback ActualizarTraspaso
 * @param {string} folio
 * @param {Partial<Traspaso>} cambios
 * @returns {Promise<Traspaso>}
 * @throws {ErrorNoEncontrado}
 *
 * @callback ListarTraspasos
 * @param {{ sucursalIds?: (number|string)[], estado?: string }} [filtro] sucursalIds: origen o destino
 * @returns {Promise<Traspaso[]>} más reciente primero (folio descendente)
 *
 * @typedef {Object} RepositorioTraspasos
 * @property {CrearTraspaso} crear
 * @property {ObtenerTraspaso} obtener
 * @property {ActualizarTraspaso} actualizar
 * @property {ListarTraspasos} listar
 */
export const METODOS = Object.freeze(['crear', 'obtener', 'actualizar', 'listar']);
