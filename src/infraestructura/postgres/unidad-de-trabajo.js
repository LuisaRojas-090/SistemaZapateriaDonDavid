// Unidad de trabajo PostgreSQL (dueño: backend/02). Implementa el puerto
// src/aplicacion/puertos/unidad-de-trabajo.js:
//   - Todo o nada: BEGIN … COMMIT; ante cualquier error ROLLBACK y se relanza (traducido).
//   - Aislamiento READ COMMITTED + bloqueos explícitos que ponen los repositorios
//     (`UPDATE … WHERE pares >= $n`, `SELECT … FOR UPDATE`; ver postgres.md §6).
//   - Anidamiento: `ejecutar` dentro de otra unidad reutiliza la transacción externa
//     (AsyncLocalStorage); si la externa falla, se revierte todo.
//   - Reintento automático UNA vez ante 40001 (serialización) o 40P01 (interbloqueo).
import { AsyncLocalStorage } from 'node:async_hooks';
import { REINTENTABLES, traducirError } from './errores.js';

/**
 * @param {{
 *   pool: import('pg').Pool,
 *   crearRepos: (ejecutor: import('pg').PoolClient, contexto: { enTransaccion: true, paraActualizar: string }) => object,
 *   reintentos?: number,
 *   registro?: { warn: (texto: string) => void },
 * }} opciones
 * @returns {import('../../aplicacion/puertos/unidad-de-trabajo.js').UnidadDeTrabajo & { enTransaccion: () => boolean }}
 */
export function crearUnidadDeTrabajo({ pool, crearRepos, reintentos = 1, registro = console }) {
  const transaccionActual = new AsyncLocalStorage();

  async function unIntento(trabajo) {
    let cliente;
    try {
      cliente = await pool.connect();
      // B-006: un error del cliente prestado (conexión perdida) no debe tumbar el proceso; la consulta en curso falla.
      cliente.on('error', () => {});
    } catch (error) {
      throw traducirError(error);
    }
    let clienteDanado;
    try {
      await cliente.query('BEGIN ISOLATION LEVEL READ COMMITTED');
      const repos = crearRepos(cliente, { enTransaccion: true, paraActualizar: ' FOR UPDATE' });
      const resultado = await transaccionActual.run({ repos }, () => trabajo(repos));
      await cliente.query('COMMIT');
      return resultado;
    } catch (error) {
      try {
        await cliente.query('ROLLBACK');
      } catch (errorRollback) {
        // Conexión rota a mitad de la transacción: el cliente se descarta (no vuelve al pool).
        clienteDanado = errorRollback;
      }
      throw traducirError(error);
    } finally {
      cliente.release(clienteDanado);
    }
  }

  return {
    async ejecutar(trabajo) {
      const externa = transaccionActual.getStore();
      if (externa) return trabajo(externa.repos);
      for (let intento = 0; ; intento += 1) {
        try {
          return await unIntento(trabajo);
        } catch (error) {
          if (intento < reintentos && REINTENTABLES.includes(error?.codigoPg)) {
            registro.warn(`[postgres] unidad de trabajo reintentada (${error.codigoPg})`);
            continue;
          }
          throw error;
        }
      }
    },
    /** true si se llama desde dentro de una unidad de trabajo (diagnóstico y pruebas). */
    enTransaccion() {
      return Boolean(transaccionActual.getStore());
    },
  };
}
