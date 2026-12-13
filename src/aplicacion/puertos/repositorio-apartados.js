/**
 * @module RepositorioApartados
 *
 * @typedef {import('../../dominio/entidades/apartado.js').Apartado} Apartado
 *
 * @callback CrearApartado
 * @param {Apartado} apartado con folio ya asignado
 * @returns {Promise<Apartado>}
 * @throws {ErrorConflicto} si el folio ya existe
 *
 * @callback ObtenerApartado
 * @param {string} folio
 * @returns {Promise<Apartado|null>}
 *
 * @callback ActualizarApartado
 * @param {string} folio
 * @param {Partial<Apartado>} cambios (`historial` se reemplaza completo: manda el arreglo nuevo)
 * @returns {Promise<Apartado>}
 * @throws {ErrorNoEncontrado}
 *
 * @callback ListarApartados
 * @param {{ clienteId?: number|string, sucursalIds?: (number|string)[], estados?: string[] }} [filtro]
 * @returns {Promise<Apartado[]>} más reciente primero (fechaSolicitud y folio descendentes)
 *
 * @typedef {Object} RepositorioApartados
 * @property {CrearApartado} crear
 * @property {ObtenerApartado} obtener
 * @property {ActualizarApartado} actualizar
 * @property {ListarApartados} listar
 */
export const METODOS = Object.freeze(['crear', 'obtener', 'actualizar', 'listar']);
