/**
 * @module RepositorioUsuarios
 * Personal y clientes. Devuelve entidades `normalizarUsuario` (incluyen `hashContrasena`:
 * los casos de uso deben quitarlo con `usuarioPublico` antes de responder).
 *
 * @typedef {import('../../dominio/entidades/usuario.js').Usuario} Usuario
 *
 * @callback ListarUsuarios
 * @param {{ roles?: string[], sucursalId?: number|string, activo?: boolean }} [filtro]
 * @returns {Promise<Usuario[]>} ordenados por nombre
 *
 * @callback ObtenerUsuario
 * @param {number|string} id
 * @returns {Promise<Usuario|null>}
 *
 * @callback BuscarUsuarioPorNombreDeUsuario
 * @param {string} usuario sin distinguir mayúsculas
 * @returns {Promise<Usuario|null>} (activo o no)
 *
 * @callback CrearUsuario
 * @param {Omit<Usuario, 'id'>} datos
 * @returns {Promise<Usuario>} con `id` asignado
 * @throws {ErrorConflicto} M-AUT-03 (campo `usuario`) si el usuario ya existe (único global entre personal y clientes)
 *
 * @callback ActualizarUsuario
 * @param {number|string} id
 * @param {Partial<Usuario>} cambios (no se puede cambiar `id` ni `usuario`)
 * @returns {Promise<Usuario>}
 * @throws {ErrorNoEncontrado}
 *
 * @typedef {Object} RepositorioUsuarios
 * @property {ListarUsuarios} listar
 * @property {ObtenerUsuario} obtener
 * @property {BuscarUsuarioPorNombreDeUsuario} buscarPorUsuario
 * @property {CrearUsuario} crear
 * @property {ActualizarUsuario} actualizar
 */
export const METODOS = Object.freeze(['listar', 'obtener', 'buscarPorUsuario', 'crear', 'actualizar']);
