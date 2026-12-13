/**
 * @module RepositorioVentas
 *
 * @typedef {import('../../dominio/entidades/venta.js').Venta} Venta
 *
 * @callback CrearVenta
 * @param {Venta} venta con folio ya asignado (servicio folios.js)
 * @returns {Promise<Venta>}
 * @throws {ErrorConflicto} si el folio o el idOperacion ya existen
 *
 * @callback ObtenerVenta
 * @param {string} folio
 * @returns {Promise<Venta|null>}
 *
 * @callback BuscarVentaPorIdOperacion
 * @param {string} idOperacion
 * @returns {Promise<Venta|null>}
 *
 * @callback ListarVentas
 * @param {{ desde?: string, hasta?: string, sucursalIds?: (number|string)[], origen?: string }} [filtro] `hasta` exclusivo
 * @returns {Promise<Venta[]>} más reciente primero
 *
 * @typedef {Object} RepositorioVentas
 * @property {CrearVenta} crear
 * @property {ObtenerVenta} obtener
 * @property {BuscarVentaPorIdOperacion} buscarPorIdOperacion
 * @property {ListarVentas} listar
 */
export const METODOS = Object.freeze(['crear', 'obtener', 'buscarPorIdOperacion', 'listar']);
