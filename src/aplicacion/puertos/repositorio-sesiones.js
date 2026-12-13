/**
 * @module RepositorioSesiones
 * Revoca las sesiones abiertas de un usuario (al eliminar un empleado o asignar contraseña temporal).
 * En el modo simulado no hace nada (las sesiones viven en memoria y el middleware de sesión
 * verifica que el usuario siga activo en cada petición).
 *
 * @callback RevocarSesionesDeUsuario
 * @param {number|string} usuarioId
 * @returns {Promise<number>} cuántas sesiones se revocaron
 *
 * @typedef {Object} RepositorioSesiones
 * @property {RevocarSesionesDeUsuario} revocarDeUsuario
 */
export const METODOS = Object.freeze(['revocarDeUsuario']);
