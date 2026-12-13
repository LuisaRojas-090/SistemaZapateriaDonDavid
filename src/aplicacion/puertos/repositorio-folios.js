/**
 * @module RepositorioFolios
 * Contadores globales por tipo (6.18). Úsalo con el servicio `aplicacion/comun/folios.js`.
 *
 * @callback SiguienteFolio
 * @param {'V'|'AP'|'T'} tipo
 * @returns {Promise<number>} el siguiente número (1, 2, 3…), consecutivo y sin repetir aun en concurrencia.
 *   Dentro de una unidad de trabajo que falla, el número se revierte.
 *
 * @callback ActualFolio
 * @param {'V'|'AP'|'T'} tipo
 * @returns {Promise<number>} el último asignado (0 si ninguno)
 *
 * @typedef {Object} RepositorioFolios
 * @property {SiguienteFolio} siguiente
 * @property {ActualFolio} actual
 */
export const METODOS = Object.freeze(['siguiente', 'actual']);
