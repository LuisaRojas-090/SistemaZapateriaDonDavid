// Tarea de vencimientos de apartados (dueño: backend/06). Reglas 6.6 y 6.7; estrategia en
// docs/contratos/postgres.md §14.3.
//
// La REGLA no vive aquí: la aplica el caso de uso `revisarVencimientos` (frontend/07). La infraestructura no
// puede importar casos de uso (pruebas/unitarias/dominio/capas.test.js), así que esta pieza recibe la revisión
// como función y solo agrega lo que es de infraestructura:
//
// 1. EXCLUSIÓN ENTRE INSTANCIAS: con PostgreSQL toma `pg_try_advisory_lock(CLAVE)` en una conexión propia del
//    pool y la conserva mientras corre la revisión. Si otra instancia del servidor ya la tiene, esta NO espera:
//    se salta la vuelta (la otra ya está venciendo) y lo registra. Si el proceso muere, PostgreSQL libera el
//    bloqueo al cerrarse la conexión: nunca queda trabado.
//    No es la única defensa: `apartados.listar` dentro de la unidad de trabajo bloquea las filas vivas y
//    reevalúa su estado (postgres.md §14.3), así que aun sin este bloqueo un apartado no se vence dos veces.
//    El bloqueo consultivo evita el trabajo duplicado y las esperas entre instancias.
// 2. REGISTRO: una línea por vuelta con cuántos apartados venció y cuántos clientes bloqueó.
//
// Sin pool (modo simulado, un solo proceso) solo ejecuta y registra.
// La programación (al iniciar y cada hora) la hace src/presentacion/modulos/apartados/tareas.js con
// `cargarTareas` de servidor.js; esta pieza le llega por el contenedor: `contenedor.tareas.vencimientos`.

/** Clave del bloqueo consultivo (una sola clave de 64 bits; no se cruza con los de dos claves de 32). */
export const CLAVE_BLOQUEO_VENCIMIENTOS = 6_060_606;

/**
 * Ejecuta `trabajo` solo si esta conexión obtiene el bloqueo consultivo de sesión `clave`.
 * @template T
 * @param {import('pg').Pool} pool
 * @param {number} clave
 * @param {() => Promise<T>} trabajo
 * @returns {Promise<{ ejecutada: true, resultado: T } | { ejecutada: false }>}
 */
export async function conBloqueoConsultivo(pool, clave, trabajo) {
  const cliente = await pool.connect();
  cliente.on('error', () => {}); // B-006: conexión perdida durante la tarea no tumba el proceso
  let danado;
  try {
    const { rows } = await cliente.query('SELECT pg_try_advisory_lock($1::bigint) AS obtenido', [clave]);
    if (!rows[0].obtenido) return { ejecutada: false };
    try {
      return { ejecutada: true, resultado: await trabajo() };
    } finally {
      try {
        await cliente.query('SELECT pg_advisory_unlock($1::bigint)', [clave]);
      } catch (error) {
        danado = error; // conexión rota: se descarta (el servidor ya soltó el bloqueo al perderla)
      }
    }
  } finally {
    cliente.release(danado);
  }
}

/**
 * @param {{ pool?: import('pg').Pool|null, registro?: { log?: Function, info?: Function } }} [opciones]
 * @returns {(revisar: () => Promise<{ vencidos: string[], incumplimientos: string[], bloqueados: (number|string)[] }>) =>
 *   Promise<{ ejecutada: boolean, vencidos: string[], incumplimientos: string[], bloqueados: (number|string)[] }>}
 *   Llama a `revisar` (el caso de uso ya ligado al contenedor) con la exclusión y el registro.
 */
export function crearTareaVencimientos({ pool = null, registro = console } = {}) {
  const escribir = (texto) => (registro.info ?? registro.log ?? console.log).call(registro, texto);
  return async function ejecutarVencimientos(revisar) {
    const vuelta = pool ? await conBloqueoConsultivo(pool, CLAVE_BLOQUEO_VENCIMIENTOS, revisar) : { ejecutada: true, resultado: await revisar() };
    if (!vuelta.ejecutada) {
      escribir('[vencimientos] otra instancia está revisando los vencimientos; se omite esta vuelta.');
      return { ejecutada: false, vencidos: [], incumplimientos: [], bloqueados: [] };
    }
    const { vencidos = [], incumplimientos = [], bloqueados = [] } = vuelta.resultado ?? {};
    const clientes = new Set(bloqueados.map(String)).size;
    escribir(
      `[vencimientos] ${vencidos.length} apartado(s) vencido(s)${vencidos.length ? ` (${vencidos.join(', ')})` : ''}, ` +
        `${clientes} cliente(s) bloqueado(s).`,
    );
    return { ejecutada: true, vencidos, incumplimientos, bloqueados };
  };
}
