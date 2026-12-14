// Almacén de sesiones de express-session en PostgreSQL (dueño: backend/04; DB-17).
// Lo carga index.js por convención y lo entrega como `almacenSesiones`; el middleware de sesión
// (src/presentacion/middlewares/sesion.js) lo usa sin cambios.
//
// - Tabla `sesiones` (sid, sess json, expire timestamptz) creada por la migración 0006 (backend/03):
//   sin `createTableIfMissing`.
// - `expire` = vencimiento de la cookie (maxAge 30 min con `rolling`): cada petición lo renueva.
//   La inactividad de 30 min (6.20, escenario 20) la sigue decidiendo `contextoSesion` con el reloj
//   inyectable (SC-07); el almacén solo guarda y descarta filas vencidas.
// - Limpieza de sesiones vencidas cada 15 min (temporizador `unref`, se detiene con `close()`,
//   que llama `cerrar()` del índice antes de `pool.end()`). Usa el pool de la aplicación, no lo cierra.
import session from 'express-session';
import connectPgSimple from 'connect-pg-simple';

export const TABLA_SESIONES = 'sesiones';
export const LIMPIEZA_SESIONES_SEGUNDOS = 15 * 60;

/**
 * @param {{ pool: import('pg').Pool, entorno?: object, registro?: Pick<Console, 'error'> }} deps
 * @returns {import('express-session').Store & { close: () => Promise<void> }}
 */
export function crearAlmacenSesiones({ pool, registro = console }) {
  const AlmacenPg = connectPgSimple(session);
  return new AlmacenPg({
    pool,
    tableName: TABLA_SESIONES,
    createTableIfMissing: false,
    pruneSessionInterval: LIMPIEZA_SESIONES_SEGUNDOS,
    // Nunca se registra el contenido de la sesión: solo el error de la base.
    errorLog: (...args) => registro.error('[sesiones]', ...args.map((a) => (a instanceof Error ? a.message : a))),
  });
}
