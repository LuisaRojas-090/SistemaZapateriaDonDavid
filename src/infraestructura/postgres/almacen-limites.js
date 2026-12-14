// Almacén persistente de express-rate-limit en PostgreSQL (dueño: backend/04; DB-17, SC-08).
// Lo expone index.js como `almacenLimites`; el contenedor lo pasa a src/seguridad/limitadores.js.
// Así el límite de M-AUT-02 (5 intentos FALLIDOS por IP + usuario en 15 min, D-05) no se reinicia
// al reiniciar el servidor y se comparte entre procesos.
//
// Tabla `limites_intentos (clave PK, intentos, reinicia_en)` de la migración 0008 (backend/03).
// La ventana es fija: empieza con el primer intento y dura `windowMs`; al vencer, el siguiente
// intento reinicia el conteo en 1 (misma semántica que el MemoryStore de express-rate-limit).
// Todo el cálculo de tiempo usa el reloj de la base (`now()`), igual para todos los procesos.
import { consultar, consultarUno, ejecutarConteo } from './repositorios/_comun.js';

const QUINCE_MIN_MS = 15 * 60 * 1000;

/**
 * @param {{ pool: import('pg').Pool, intervaloLimpiezaMs?: number, registro?: Pick<Console, 'error'> }} deps
 * @returns {import('express-rate-limit').Store & { limpiar: () => Promise<number> }}
 */
export function crearAlmacenLimites({ pool, intervaloLimpiezaMs = QUINCE_MIN_MS, registro = console }) {
  let ventanaMs = QUINCE_MIN_MS;
  let temporizador = null;

  const aInfo = (fila) => (fila ? { totalHits: fila.intentos, resetTime: fila.reinicia_en } : undefined);

  const almacen = {
    /** Las claves viven en la base: un mismo conteo para todas las instancias (y tras reiniciar). */
    localKeys: false,

    init(opciones) {
      if (Number.isFinite(opciones?.windowMs) && opciones.windowMs > 0) ventanaMs = opciones.windowMs;
      if (!temporizador && intervaloLimpiezaMs > 0) {
        temporizador = setInterval(() => {
          almacen.limpiar().catch((e) => registro.error('[limites] No se pudieron limpiar los contadores vencidos:', e.message));
        }, intervaloLimpiezaMs);
        temporizador.unref();
      }
    },

    async get(clave) {
      const fila = await consultarUno(
        pool,
        'SELECT intentos, reinicia_en FROM limites_intentos WHERE clave = $1 AND reinicia_en > now()',
        [clave],
      );
      return aInfo(fila);
    },

    /** Atómico (una sola sentencia con ON CONFLICT): dos intentos simultáneos cuentan 2. */
    async increment(clave) {
      const fila = await consultarUno(
        pool,
        `INSERT INTO limites_intentos AS l (clave, intentos, reinicia_en)
         VALUES ($1, 1, now() + make_interval(secs => $2::double precision / 1000))
         ON CONFLICT (clave) DO UPDATE SET
           intentos    = CASE WHEN l.reinicia_en <= now() THEN 1 ELSE l.intentos + 1 END,
           reinicia_en = CASE WHEN l.reinicia_en <= now() THEN excluded.reinicia_en ELSE l.reinicia_en END
         RETURNING intentos, reinicia_en`,
        [clave, ventanaMs],
      );
      return aInfo(fila);
    },

    /** Lo llama express-rate-limit tras un inicio correcto (skipSuccessfulRequests). */
    async decrement(clave) {
      await ejecutarConteo(
        pool,
        'UPDATE limites_intentos SET intentos = greatest(intentos - 1, 0) WHERE clave = $1 AND reinicia_en > now()',
        [clave],
      );
    },

    async resetKey(clave) {
      await ejecutarConteo(pool, 'DELETE FROM limites_intentos WHERE clave = $1', [clave]);
    },

    async resetAll() {
      await consultar(pool, 'DELETE FROM limites_intentos');
    },

    /** Borra los contadores cuya ventana ya terminó. @returns {Promise<number>} */
    limpiar() {
      return ejecutarConteo(pool, 'DELETE FROM limites_intentos WHERE reinicia_en < now()');
    },

    /** Detiene la limpieza periódica (lo llama `cerrar()` del índice antes de cerrar el pool). */
    shutdown() {
      if (temporizador) clearInterval(temporizador);
      temporizador = null;
    },
  };
  return almacen;
}
