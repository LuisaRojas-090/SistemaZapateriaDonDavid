// RepositorioFolios en PostgreSQL (dueño: backend/06). Puerto: src/aplicacion/puertos/repositorio-folios.js.
// Contrato: pruebas/contratos/suites/folios.js. Estrategia: docs/contratos/postgres.md §14.3.
//
// Una fila contador por tipo (tabla `folios`, la crea la semilla en 0). `siguiente` es UNA sentencia que
// incrementa y devuelve el número:
//   - El bloqueo de fila que toma el UPDATE serializa a los concurrentes: dos peticiones nunca leen el
//     mismo valor (20 simultáneas → 1…20 sin repetir ni saltar).
//   - Dentro de una unidad de trabajo el incremento es parte de la transacción: si se revierte, el número
//     no se consume (sin huecos). El bloqueo dura hasta el COMMIT, así que las ventas que piden folio se
//     confirman en el orden de sus folios.
//   - Si la fila del tipo no existiera (base sin semilla), `INSERT … ON CONFLICT` la crea con 1, con el
//     mismo bloqueo.
// El formato `V-000001` lo da `siguienteFolio` (aplicacion/comun/folios.js); el puerto devuelve el número.
import { TIPOS_FOLIO } from '../../../dominio/reglas-negocio/folios.js';
import { consultarUno } from './_comun.js';

/** Mismo error que el simulado para un tipo desconocido (es un error de programación, no de negocio). */
function verificarTipo(tipo) {
  if (!TIPOS_FOLIO.includes(tipo)) throw new Error(`Tipo de folio desconocido: ${tipo}`);
}

/**
 * @param {import('pg').Pool|import('pg').PoolClient} ejecutor
 * @returns {import('../../../aplicacion/puertos/repositorio-folios.js').RepositorioFolios}
 */
export function crearRepositorioFolios(ejecutor) {
  return {
    async siguiente(tipo) {
      verificarTipo(tipo);
      const fila = await consultarUno(
        ejecutor,
        `INSERT INTO folios (tipo, ultimo) VALUES ($1, 1)
         ON CONFLICT (tipo) DO UPDATE SET ultimo = folios.ultimo + 1
         RETURNING ultimo`,
        [tipo],
      );
      return fila.ultimo;
    },
    async actual(tipo) {
      verificarTipo(tipo);
      const fila = await consultarUno(ejecutor, 'SELECT ultimo FROM folios WHERE tipo = $1', [tipo]);
      return fila?.ultimo ?? 0;
    },
  };
}
