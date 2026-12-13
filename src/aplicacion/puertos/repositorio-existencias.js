/**
 * @module RepositorioExistencias
 * Existencias por (sku, sucursalId, talla). **Nunca deja pares negativos.**
 * `descontar` es atómico: verifica y descuenta en un solo paso (en PostgreSQL:
 * `UPDATE … SET pares = pares - $n WHERE … AND pares >= $n` o `SELECT … FOR UPDATE`).
 *
 * @typedef {import('../../dominio/entidades/existencia.js').Existencia} Existencia
 *
 * @callback ListarExistencias
 * @param {{ sku?: string, skus?: string[], sucursalId?: number|string, sucursalIds?: (number|string)[], conPares?: boolean }} [filtro]
 * @returns {Promise<Existencia[]>} incluye filas con 0 pares salvo `conPares: true`; orden sku, sucursalId, talla
 *
 * @callback ObtenerExistencia
 * @param {string} sku
 * @param {number|string} sucursalId
 * @param {number} talla
 * @returns {Promise<Existencia|null>}
 *
 * @callback FijarExistencia
 * @param {string} sku
 * @param {number|string} sucursalId
 * @param {number} talla
 * @param {number} pares entero ≥ 0 (crea la fila si no existe; 0 la conserva)
 * @returns {Promise<Existencia>}
 * @throws {ErrorValidacion} si `pares` no es entero ≥ 0
 *
 * @callback SumarExistencia
 * @param {string} sku
 * @param {number|string} sucursalId
 * @param {number} talla
 * @param {number} pares entero > 0
 * @returns {Promise<Existencia>} con el total nuevo (crea la fila si no existe)
 *
 * @callback DescontarExistencia
 * @param {string} sku
 * @param {number|string} sucursalId
 * @param {number} talla
 * @param {number} pares entero > 0
 * @returns {Promise<Existencia>} con el total nuevo
 * @throws {ErrorConflicto} si no alcanza (`datos: { sku, sucursalId, talla, disponibles }`); no cambia nada
 *
 * @typedef {Object} RepositorioExistencias
 * @property {ListarExistencias} listar
 * @property {ObtenerExistencia} obtener
 * @property {FijarExistencia} fijar
 * @property {SumarExistencia} sumar
 * @property {DescontarExistencia} descontar
 */
export const METODOS = Object.freeze(['listar', 'obtener', 'fijar', 'sumar', 'descontar']);
