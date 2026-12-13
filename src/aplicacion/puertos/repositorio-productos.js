/**
 * @module RepositorioProductos
 * Modelos del catálogo. Las existencias viven en RepositorioExistencias.
 *
 * @typedef {import('../../dominio/entidades/producto.js').Producto} Producto
 *
 * @callback ListarProductos
 * @param {{ skus?: string[] }} [filtro]
 * @returns {Promise<Producto[]>} ordenados por SKU
 *
 * @callback ObtenerProducto
 * @param {string} sku sin distinguir mayúsculas
 * @returns {Promise<Producto|null>}
 *
 * @callback CrearProducto
 * @param {Producto} datos
 * @returns {Promise<Producto>}
 * @throws {ErrorConflicto} M-PR-11 (campo `sku`) si el SKU ya existe
 *
 * @callback ActualizarProducto
 * @param {string} sku
 * @param {Partial<Producto>} cambios (no se cambia `sku`; `actualizadoEn` lo pone quien llama)
 * @returns {Promise<Producto>}
 * @throws {ErrorNoEncontrado}
 *
 * @typedef {Object} RepositorioProductos
 * @property {ListarProductos} listar
 * @property {ObtenerProducto} obtener
 * @property {CrearProducto} crear
 * @property {ActualizarProducto} actualizar
 */
export const METODOS = Object.freeze(['listar', 'obtener', 'crear', 'actualizar']);
