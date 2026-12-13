/**
 * @module UnidadDeTrabajo
 * Ejecuta varias operaciones como una sola: o se aplican todas o ninguna.
 *
 * @typedef {import('./index.js').Repositorios} Repositorios
 *
 * @callback EjecutarUnidad
 * @template T
 * @param {(repos: Repositorios) => Promise<T>} trabajo usa SOLO los `repos` que recibe
 * @returns {Promise<T>} lo que devuelva `trabajo`
 * @throws lo que lance `trabajo`, después de revertir todos los cambios
 *
 * Garantías:
 * - Atomicidad: si `trabajo` lanza, ningún cambio (existencias, folios, movimientos…) queda guardado.
 * - Aislamiento: dos unidades concurrentes no ven cambios a medias; con `descontar` atómico,
 *   dos ventas del último par → una se aplica y la otra recibe ErrorConflicto.
 * - Anidamiento: llamar `ejecutar` dentro de otra unidad reutiliza la unidad externa.
 *
 * @typedef {Object} UnidadDeTrabajo
 * @property {EjecutarUnidad} ejecutar
 */
export const METODOS = Object.freeze(['ejecutar']);
