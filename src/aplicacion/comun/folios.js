// Regla 6.18: folios consecutivos globales con 6 dígitos (V-000001, AP-000001, T-000001).
import { formatearFolio } from '../../dominio/reglas-negocio/folios.js';

export { folioProvisional, esFolioProvisional } from '../../dominio/reglas-negocio/folios.js';

/**
 * Úsalo dentro de la unidad de trabajo para que el número se revierta si la operación falla.
 * @param {import('../puertos/index.js').Repositorios} repos
 * @param {'V'|'AP'|'T'} tipo
 * @returns {Promise<string>}
 */
export async function siguienteFolio(repos, tipo) {
  const n = await repos.folios.siguiente(tipo);
  return formatearFolio(tipo, n);
}
