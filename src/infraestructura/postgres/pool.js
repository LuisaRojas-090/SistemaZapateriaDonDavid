// Pool de conexiones a PostgreSQL (dueño: backend/02). Lo comparten los repositorios fuera de
// transacción, la unidad de trabajo (toma un cliente por transacción), la salud y el almacén de sesiones.
import pg from 'pg';

/** OID de los tipos que se convierten a número de JavaScript. */
const OID = Object.freeze({ int8: 20, numeric: 1700 });

/** Configuración fija del pool (plan-backend §2.2 y agents/backend/02). */
export const CONFIGURACION_POOL = Object.freeze({
  max: 10,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
  statementTimeoutMs: 10_000,
  zonaHoraria: 'UTC',
});

/**
 * Convertidores de tipos propios de este pool (no se toca el global de `pg`):
 * - `bigint` (int8: `count(*)`, `sum()` de enteros) → Number. Los conteos del sistema caben de sobra
 *   en 2^53; si alguno no cupiera se lanza un error en lugar de perder precisión en silencio.
 * - `numeric` → Number (promedios o sumas en pesos). El dinero se guarda en centavos `integer`/`bigint`.
 * - `timestamptz`/`date` se dejan como los entrega `pg` (Date y texto ISO respectivamente).
 */
const tipos = {
  getTypeParser(oid, formato) {
    if (oid === OID.int8) {
      return (texto) => {
        const n = Number(texto);
        if (!Number.isSafeInteger(n)) throw new Error(`Entero fuera de rango seguro: ${texto}`);
        return n;
      };
    }
    if (oid === OID.numeric) return (texto) => Number(texto);
    return pg.types.getTypeParser(oid, formato);
  },
};

/**
 * Crea el pool. `opciones` solo existe para pruebas (por ejemplo `max` más chico).
 * @param {string} databaseUrl postgres://usuario:clave@host:5432/base
 * @param {{ max?: number, nombreAplicacion?: string, alErrorInactivo?: (error: Error) => void }} [opciones]
 * @returns {import('pg').Pool}
 */
export function crearPool(databaseUrl, opciones = {}) {
  if (!databaseUrl) {
    throw new Error('MODO_DATOS=postgres necesita DATABASE_URL (postgres://usuario:clave@host:5432/base).');
  }
  const c = CONFIGURACION_POOL;
  const pool = new pg.Pool({
    connectionString: databaseUrl,
    max: opciones.max ?? c.max,
    idleTimeoutMillis: c.idleTimeoutMillis,
    connectionTimeoutMillis: c.connectionTimeoutMillis,
    statement_timeout: c.statementTimeoutMs,
    // Parámetros de sesión enviados al conectar: sin consulta extra por conexión.
    options: `-c TimeZone=${c.zonaHoraria} -c client_encoding=UTF8`,
    application_name: opciones.nombreAplicacion ?? 'zapateria-don-david',
    types: tipos,
  });
  // Un cliente inactivo que pierde la conexión emite 'error' en el pool; sin este manejador
  // el proceso termina. El pool descarta ese cliente y abre otro cuando haga falta.
  pool.on('error', opciones.alErrorInactivo ?? ((error) => console.error(`[postgres] conexión inactiva perdida: ${error.code ?? ''} ${error.message}`)));
  return pool;
}

/**
 * `SELECT 1` con el pool. Nunca lanza: la salud responde 503 si devuelve false.
 * @param {import('pg').Pool} pool
 * @returns {Promise<boolean>}
 */
export async function verificarConexion(pool) {
  try {
    const { rows } = await pool.query('SELECT 1 AS ok');
    return rows[0]?.ok === 1;
  } catch {
    return false;
  }
}

/**
 * Cierre ordenado: espera a que se devuelvan los clientes en uso y cierra todas las conexiones.
 * Es seguro llamarlo dos veces. `servidor.js` lo invoca (vía `contenedor.cerrar()`) con SIGINT/SIGTERM.
 * @param {import('pg').Pool} pool
 */
export async function cerrarPool(pool) {
  if (pool.ended || pool.ending) return;
  await pool.end();
}
