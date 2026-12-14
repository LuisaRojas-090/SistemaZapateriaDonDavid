// npm run db:reiniciar — borra y recrea el esquema `public`, aplica las migraciones y siembra
// (dueño: backend/03). Lo usan QA y el integrador antes de cada suite. Debe tardar < 10 s.
// Se niega a ejecutarse con NODE_ENV=production. Usa DATABASE_URL (.env o entorno).
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import pg from 'pg';
import { migrar } from './migrar.js';
import { describirConteos, hashDeSemilla, leerSemilla, sembrar } from './sembrar.js';

/**
 * @param {{ databaseUrl: string, entorno?: NodeJS.ProcessEnv, registro?: { log: Function } }} opciones
 * @returns {Promise<{ conteos: object, migraciones: string[], ms: number }>}
 */
export async function reiniciarBase({ databaseUrl, entorno = process.env, registro = console }) {
  if (entorno.NODE_ENV === 'production') {
    throw new Error('db:reiniciar borra toda la base: no se ejecuta con NODE_ENV=production.');
  }
  if (!databaseUrl) throw new Error('Falta DATABASE_URL (en .env o en el entorno).');
  const inicio = Date.now();
  // El hash primero: si falta CONTRASENA_SEMILLA no se borra nada.
  const [hashContrasena, semilla] = [await hashDeSemilla(entorno.CONTRASENA_SEMILLA), leerSemilla()];

  const cliente = new pg.Client({ connectionString: databaseUrl, options: '-c TimeZone=UTC -c client_encoding=UTF8' });
  await cliente.connect();
  try {
    await cliente.query('SET client_min_messages TO warning'); // sin avisos "drop cascades to …"
    await cliente.query('DROP SCHEMA IF EXISTS public CASCADE');
    await cliente.query('CREATE SCHEMA public');
    const { aplicadas } = await migrar({ cliente, registro });
    await cliente.query('BEGIN');
    try {
      const conteos = await sembrar(cliente, { semilla, hashContrasena });
      await cliente.query('COMMIT');
      return { conteos, migraciones: aplicadas, ms: Date.now() - inicio };
    } catch (error) {
      await cliente.query('ROLLBACK').catch(() => {});
      throw error;
    }
  } finally {
    await cliente.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  (async () => {
    await import('dotenv/config');
    const r = await reiniciarBase({ databaseUrl: process.env.DATABASE_URL });
    console.log(`Base reiniciada en ${r.ms} ms: ${r.migraciones.length} migraciones; ${describirConteos(r.conteos)}.`);
    console.log('Cuentas semilla: admin, encargado y vendedor, con la contraseña de CONTRASENA_SEMILLA (temporal).');
  })().catch((error) => {
    console.error(`✖ ${error.message}`); // nunca DATABASE_URL (lleva la contraseña)
    process.exit(1);
  });
}
