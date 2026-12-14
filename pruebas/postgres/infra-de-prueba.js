// Fábrica de infraestructura PostgreSQL para las pruebas de contrato (dueño: backend/02).
//
// crearInfraDePrueba(url) deja la base de pruebas con la semilla (< 1 s, DB-09) y devuelve una
// infraestructura NUEVA: { repos, unidadDeTrabajo, almacenFotos, …, cerrar }.
//   1. La primera vez por proceso aplica las migraciones de db/migraciones/ (db/migrar.js).
//   2. Cada vez: TRUNCATE … RESTART IDENTITY CASCADE de todas las tablas (salvo `migraciones`)
//      y carga docs/datos-semilla.json con `sembrar(ejecutor, { semilla, hashContrasena })`
//      de db/sembrar.js (backend/03), con bcrypt de costo 4 precalculado (como simulado.test.js).
//
// Protecciones: la URL de pruebas debe ser distinta de DATABASE_URL y el nombre de la base debe
// contener "prueba" o "test" (se vacía por completo en cada prueba). Nunca en producción.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import bcrypt from 'bcrypt';
import pg from 'pg';
import { migrar } from '../../db/migrar.js';
import { crearInfraestructura } from '../../src/infraestructura/postgres/index.js';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const silencio = { log() {}, warn() {}, error() {} };

let compartido = null; // { pool, tablas, sembrar, semilla, hashContrasena, rutaFotos }

export function validarUrlDePruebas(url, env = process.env) {
  if (!url) throw new Error('Falta DATABASE_URL_PRUEBAS.');
  if (env.NODE_ENV === 'production') throw new Error('Las pruebas de contrato no se ejecutan con NODE_ENV=production.');
  if (env.DATABASE_URL && env.DATABASE_URL === url) {
    throw new Error('DATABASE_URL_PRUEBAS no puede ser igual a DATABASE_URL: las pruebas vacían la base en cada prueba.');
  }
  const base = decodeURIComponent(new URL(url).pathname.replace(/^\//, ''));
  if (!/prueba|test/i.test(base)) {
    throw new Error(`La base de pruebas debe llamarse con "prueba" o "test" (se recibió "${base}"): se vacía en cada prueba.`);
  }
}

async function prepararUnaVez(url) {
  if (compartido) return compartido;
  validarUrlDePruebas(url);
  const pool = new pg.Pool({ connectionString: url, max: 2, options: '-c TimeZone=UTC' });
  const cliente = await pool.connect();
  try {
    await migrar({ cliente, registro: silencio });
  } finally {
    cliente.release();
  }
  const { rows } = await pool.query(
    `SELECT format('%I.%I', schemaname, tablename) AS tabla
       FROM pg_tables
      WHERE schemaname = 'public' AND tablename <> 'migraciones'
      ORDER BY tablename`,
  );
  let sembrar = null;
  const archivoSembrar = path.join(RAIZ, 'db', 'sembrar.js');
  if (fs.existsSync(archivoSembrar)) {
    const modulo = await import(pathToFileURL(archivoSembrar).href);
    if (typeof modulo.sembrar !== 'function') throw new Error('db/sembrar.js debe exportar sembrar(ejecutor, { semilla, hashContrasena }).');
    sembrar = modulo.sembrar;
  } else {
    console.warn('[infra-de-prueba] db/sembrar.js aún no existe (backend/03): la base de pruebas queda sin semilla.');
  }
  compartido = {
    pool,
    tablas: rows.map((r) => r.tabla),
    sembrar,
    semilla: JSON.parse(fs.readFileSync(path.join(RAIZ, 'docs', 'datos-semilla.json'), 'utf8')),
    hashContrasena: bcrypt.hashSync('contrato', 4),
    rutaFotos: fs.mkdtempSync(path.join(os.tmpdir(), 'dd-fotos-pg-')),
  };
  return compartido;
}

/** Vacía todas las tablas y vuelve a cargar la semilla, en una sola transacción. */
export async function reiniciarBaseDePruebas(url) {
  const c = await prepararUnaVez(url);
  const cliente = await c.pool.connect();
  try {
    await cliente.query('BEGIN');
    if (c.tablas.length) await cliente.query(`TRUNCATE ${c.tablas.join(', ')} RESTART IDENTITY CASCADE`);
    if (c.sembrar) await c.sembrar(cliente, { semilla: c.semilla, hashContrasena: c.hashContrasena });
    await cliente.query('COMMIT');
  } catch (error) {
    await cliente.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    cliente.release();
  }
}

/**
 * @param {string} url DATABASE_URL_PRUEBAS
 * @returns {Promise<object>} infraestructura nueva con la semilla (la prueba llama a `cerrar()`)
 */
export async function crearInfraDePrueba(url) {
  await reiniciarBaseDePruebas(url);
  return crearInfraestructura({
    databaseUrl: url,
    rutaFotos: compartido.rutaFotos,
    entorno: { nodeEnv: 'test', produccion: false },
    registro: { ...silencio, error: console.error },
    avisarPendientes: false,
  });
}

/** Cierra la conexión de administración y borra la carpeta temporal de fotos (en `after`). */
export async function cerrarInfraDePrueba() {
  if (!compartido) return;
  const { pool, rutaFotos } = compartido;
  compartido = null;
  await pool.end();
  fs.rmSync(rutaFotos, { recursive: true, force: true });
}
