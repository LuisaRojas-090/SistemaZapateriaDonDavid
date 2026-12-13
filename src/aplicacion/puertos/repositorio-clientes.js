/**
 * @module RepositorioClientes
 * Datos extra de los usuarios con rol cliente (bloqueo e incumplimientos).
 *
 * @typedef {import('../../dominio/entidades/cliente.js').Cliente} Cliente
 *
 * @callback ListarClientes
 * @returns {Promise<Cliente[]>}
 *
 * @callback ObtenerCliente
 * @param {number|string} usuarioId
 * @returns {Promise<Cliente|null>}
 *
 * @callback CrearCliente
 * @param {Partial<Cliente> & { usuarioId: number|string }} datos
 * @returns {Promise<Cliente>}
 * @throws {ErrorConflicto} si ya existe para ese usuario
 * @throws {ErrorNoEncontrado} si el usuario no existe
 *
 * @callback ActualizarCliente
 * @param {number|string} usuarioId
 * @param {Partial<Cliente>} cambios
 * @returns {Promise<Cliente>}
 * @throws {ErrorNoEncontrado}
 *
 * @typedef {Object} RepositorioClientes
 * @property {ListarClientes} listar
 * @property {ObtenerCliente} obtener
 * @property {CrearCliente} crear
 * @property {ActualizarCliente} actualizar
 */
export const METODOS = Object.freeze(['listar', 'obtener', 'crear', 'actualizar']);
