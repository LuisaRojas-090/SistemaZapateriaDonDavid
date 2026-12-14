// Ejecutor de migraciones SQL (dueño: backend/02).
//
//   npm run db:migrar                      aplica las pendientes de db/migraciones/ con DATABASE_URL
//   node db/migrar.js --estado             lista aplicadas y pendientes sin aplicar nada
//   node db/migrar.js --carpeta <dir>      otra carpeta (pruebas)
//   DATABASE_URL=… node db/migrar.js       (lee .env si existe)
//
// Reglas:
// - Archivos `NNNN_descripcion.sql` (4 dígitos, minúsculas, números y guiones bajos), en orden.
// - Cada archivo se aplica en SU PROPIA transacción y se registra en
//   `migraciones (nombre, aplicada_en, suma_verificacion)`. Si falla, no queda nada de ese archivo.
// - Idempotente: lo ya aplicado se salta. Seguro con varios procesos a la vez (bloqueo consultivo).
// - Se niega a continuar si una migración aplicada cambió (suma SHA-256 distinta) o desapareció:
//   las migraciones publicadas no se editan; se agrega una nueva.
// - La suma se calcula con saltos de línea normalizados (LF) para que un checkout de Windows (CRLF)
//   no parezca un cambio.
// - No uses `CREATE INDEX CONCURRENTLY` ni `VACUUM` (no se permiten dentro de una transacción).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import pg from 'pg';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
export const CARPETA_MIGRACIONES = path.join(AQUI, 'migraciones');
export const PATRON_NOMBRE = /^\d{4}_[a-z0-9_]+\.sql$/;
/** Llave del bloqueo consultivo (constante arbitraria, única en el proyecto). */
const LLAVE_BLOQUEO = 4_210_0001;

export class ErrorMigracion extends Error {
  constructor(texto) {
    super(texto);
    this.name = 'ErrorMigracion';
  }
}

export const sumaVerificacion = (contenido) =>
  crypto.createHash('sha256').update(contenido.replace(/\r\n/g, '\n'), 'utf8').digest('hex');

/** Lee la carpeta y devuelve las migraciones en orden. Rechaza nombres inválidos o números repetidos. */
export function leerMigraciones(carpeta = CARPETA_MIGRACIONES) {
  if (!fs.existsSync(carpeta)) return [];
  const archivos = fs.readdirSync(carpeta).filter((n) => n.endsWith('.sql')).sort();
  const numeros = new Set();
  return archivos.map((nombre) => {
    if (!PATRON_NOMBRE.test(nombre)) {
      throw new ErrorMigracion(`Nombre de migración inválido: ${nombre} (usa NNNN_descripcion.sql en minúsculas).`);
    }
    const numero = nombre.slice(0, 4);
    if (numeros.has(numero)) throw new ErrorMigracion(`Hay dos migraciones con el número ${numero}.`);
    numeros.add(numero);
    const sql = fs.readFileSync(path.join(carpeta, nombre), 'utf8');
    return { nombre, sql, suma: sumaVerificacion(sql) };
  });
}

const CREAR_TABLA = `
  CREATE TABLE IF NOT EXISTS migraciones (
    nombre            text PRIMARY KEY,
    aplicada_en       timestamptz NOT NULL DEFAULT now(),
    suma_verificacion char(64) NOT NULL
  )`;

/**
 * Compara lo aplicado con los archivos. Lanza ErrorMigracion si algo aplicado cambió o falta.
 * @returns {{ pendientes: object[], aplicadas: string[] }}
 */
export function compararEstado(archivos, registradas) {
  const porNombre = new Map(archivos.map((a) => [a.nombre, a]));
  for (const r of registradas) {
    const archivo = porNombre.get(r.nombre);
    if (!archivo) {
      throw new ErrorMigracion(`La migración ${r.nombre} está aplicada pero su archivo ya no existe. No se continúa.`);
    }
    if (archivo.suma !== r.suma_verificacion.trim()) {
      throw new ErrorMigracion(
        `La migración ${r.nombre} cambió después de aplicarse (suma distinta). No edites migraciones publicadas: crea una nueva.`,
      );
    }
  }
  const aplicadas = new Set(registradas.map((r) => r.nombre));
  const pendientes = archivos.filter((a) => !aplicadas.has(a.nombre));
  const ultima = registradas.map((r) => r.nombre).sort().at(-1);
  const fueraDeOrden = ultima ? pendientes.filter((p) => p.nombre < ultima) : [];
  if (fueraDeOrden.length) {
    throw new ErrorMigracion(
      `Migraciones nuevas con número menor que la última aplicada (${ultima}): ${fueraDeOrden.map((p) => p.nombre).join(', ')}. Renúmeralas.`,
    );
  }
  return { pendientes, aplicadas: [...aplicadas].sort() };
}

/**
 * Aplica las migraciones pendientes.
 * @param {{ databaseUrl?: string, cliente?: import('pg').ClientBase, carpeta?: string, soloEstado?: boolean,
 *           registro?: { log: Function } }} opciones `cliente` permite reutilizar una conexión (pruebas)
 * @returns {Promise<{ aplicadas: string[], pendientes: string[], yaAplicadas: string[] }>}
 */
export async function migrar({ databaseUrl, cliente: clienteExterno, carpeta = CARPETA_MIGRACIONES, soloEstado = false, registro = console } = {}) {
  const archivos = leerMigraciones(carpeta);
  const cliente = clienteExterno ?? new pg.Client({ connectionString: databaseUrl, options: '-c TimeZone=UTC -c client_encoding=UTF8' });
  if (!clienteExterno) {
    if (!databaseUrl) throw new ErrorMigracion('Falta DATABASE_URL.');
    await cliente.connect();
  }
  let bloqueado = false;
  try {
    await cliente.query('SELECT pg_advisory_lock($1)', [LLAVE_BLOQUEO]);
    bloqueado = true;
    await cliente.query(CREAR_TABLA);
    const { rows } = await cliente.query('SELECT nombre, suma_verificacion FROM migraciones ORDER BY nombre');
    const { pendientes, aplicadas: yaAplicadas } = compararEstado(archivos, rows);

    if (soloEstado) return { aplicadas: [], pendientes: pendientes.map((p) => p.nombre), yaAplicadas };

    const aplicadas = [];
    for (const m of pendientes) {
      const inicio = Date.now();
      try {
        await cliente.query('BEGIN');
        await cliente.query(m.sql);
        await cliente.query('INSERT INTO migraciones (nombre, suma_verificacion) VALUES ($1, $2)', [m.nombre, m.suma]);
        await cliente.query('COMMIT');
      } catch (error) {
        await cliente.query('ROLLBACK').catch(() => {});
        throw new ErrorMigracion(`Falló ${m.nombre}: ${error.message}${error.position ? ` (posición ${error.position})` : ''}. No se aplicó nada de ese archivo.`);
      }
      aplicadas.push(m.nombre);
      registro.log(`  ✔ ${m.nombre} (${Date.now() - inicio} ms)`);
    }
    return { aplicadas, pendientes: [], yaAplicadas };
  } finally {
    if (bloqueado) await cliente.query('SELECT pg_advisory_unlock($1)', [LLAVE_BLOQUEO]).catch(() => {});
    if (!clienteExterno) await cliente.end();
  }
}

// ── Línea de comandos ──────────────────────────────────────────────────────────────────────
async function principal(argv) {
  await import('dotenv/config');
  const i = argv.indexOf('--carpeta');
  const carpeta = i >= 0 ? path.resolve(argv[i + 1]) : CARPETA_MIGRACIONES;
  const soloEstado = argv.includes('--estado');
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new ErrorMigracion('Falta DATABASE_URL (en .env o en el entorno).');
  console.log(`Migraciones en ${path.relative(process.cwd(), carpeta) || carpeta}`);
  const r = await migrar({ databaseUrl, carpeta, soloEstado });
  if (soloEstado) {
    console.log(`Aplicadas (${r.yaAplicadas.length}): ${r.yaAplicadas.join(', ') || '—'}`);
    console.log(`Pendientes (${r.pendientes.length}): ${r.pendientes.join(', ') || '—'}`);
  } else if (r.aplicadas.length) {
    console.log(`Se aplicaron ${r.aplicadas.length} migraciones (ya estaban ${r.yaAplicadas.length}).`);
  } else {
    console.log(`Nada que aplicar: la base está al día (${r.yaAplicadas.length} migraciones).`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  principal(process.argv.slice(2)).catch((error) => {
    // Nunca se imprime DATABASE_URL (lleva la contraseña).
    console.error(`✖ ${error.message}`);
    process.exit(1);
  });
}
