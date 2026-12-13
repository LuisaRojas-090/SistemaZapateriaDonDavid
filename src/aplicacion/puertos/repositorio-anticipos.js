/**
 * @module RepositorioAnticipos
 * Ingresos de caja de apartados (entran en el corte de caja).
 *
 * @typedef {import('../../dominio/entidades/anticipo.js').Anticipo} Anticipo
 *
 * @callback CrearAnticipo
 * @param {Omit<Anticipo, 'id'>} datos
 * @returns {Promise<Anticipo>} con `id` asignado
 *
 * @callback ListarAnticipos
 * @param {{ desde?: string, hasta?: string, sucursalIds?: (number|string)[], apartadoFolio?: string }} [filtro]
 * @returns {Promise<Anticipo[]>} más reciente primero
 *
 * @typedef {Object} RepositorioAnticipos
 * @property {CrearAnticipo} crear
 * @property {ListarAnticipos} listar
 */
export const METODOS = Object.freeze(['crear', 'listar']);
