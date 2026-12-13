/**
 * @module RepositorioMovimientos
 * Bitácora de **solo inserción**: no hay actualizar ni eliminar.
 *
 * @typedef {import('../../dominio/entidades/movimiento.js').Movimiento} Movimiento
 *
 * @callback RegistrarMovimiento
 * @param {Omit<Movimiento, 'id'>} datos
 * @returns {Promise<Movimiento>} con `id` asignado (creciente)
 *
 * @callback ListarMovimientos
 * @param {{ sucursalId?: number|string, usuarioId?: number|string, tipo?: string,
 *           desde?: string, hasta?: string, limite?: number, desplazamiento?: number }} [filtro]
 *   `sucursalId` coincide con `sucursalId` (origen) o `destinoId`.
 * @returns {Promise<{ elementos: Movimiento[], total: number }>} más reciente primero (fecha e id descendentes)
 *
 * @callback ListarAutores
 * @returns {Promise<{ id: number|string, usuario: string, nombre: string }[]>} quienes tienen movimientos, por nombre
 *
 * @typedef {Object} RepositorioMovimientos
 * @property {RegistrarMovimiento} registrar
 * @property {ListarMovimientos} listar
 * @property {ListarAutores} listarAutores
 */
export const METODOS = Object.freeze(['registrar', 'listar', 'listarAutores']);
