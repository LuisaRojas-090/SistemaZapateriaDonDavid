/**
 * @module RepositorioSucursales
 * Contrato del repositorio de sucursales. Todas las funciones son asíncronas y devuelven
 * entidades normalizadas con `normalizarSucursal` (congeladas).
 *
 * @typedef {import('../../dominio/entidades/sucursal.js').Sucursal} Sucursal
 *
 * @callback ListarSucursales
 * @param {{ activas?: boolean }} [filtro] `activas: true` → solo activas
 * @returns {Promise<Sucursal[]>} ordenadas: principal primero y luego por nombre
 *
 * @callback ObtenerSucursal
 * @param {number|string} id
 * @returns {Promise<Sucursal|null>}
 *
 * @callback BuscarSucursalPorNombre
 * @param {string} nombre sin distinguir mayúsculas ni espacios extra
 * @returns {Promise<Sucursal|null>}
 *
 * @callback CrearSucursal
 * @param {{ nombre: string, principal?: boolean, activa?: boolean, whatsapp?: string, creadaEn?: string }} datos
 * @returns {Promise<Sucursal>} con `id` asignado
 * @throws {ErrorConflicto} M-SU-02 (campo `nombre`) si el nombre ya existe sin distinguir mayúsculas
 *
 * @callback ActualizarSucursal
 * @param {number|string} id
 * @param {Partial<Pick<Sucursal, 'nombre'|'activa'|'whatsapp'|'principal'>>} cambios
 * @returns {Promise<Sucursal>}
 * @throws {ErrorNoEncontrado} si no existe
 * @throws {ErrorConflicto} M-SU-02 si el nuevo nombre ya existe
 *
 * @typedef {Object} RepositorioSucursales
 * @property {ListarSucursales} listar
 * @property {ObtenerSucursal} obtener
 * @property {BuscarSucursalPorNombre} buscarPorNombre
 * @property {CrearSucursal} crear
 * @property {ActualizarSucursal} actualizar
 */
export const METODOS = Object.freeze(['listar', 'obtener', 'buscarPorNombre', 'crear', 'actualizar']);
