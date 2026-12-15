// npm run db:respaldar [-- --sin-fotos]   (backend/11, docs/despliegue.md §6)
// Crea en respaldos/:
//   AAAA-MM-DD-HHMM.sql.gz         pg_dump comprimido de la base (contenedor "db")
//   AAAA-MM-DD-HHMM-fotos.tar.gz   las fotos de productos (volumen "fotos")
// La base debe estar arriba (npm run levantar). Restaurar: npm run db:restaurar -- respaldos/AAAA-MM-DD-HHMM.sql.gz
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { pipeline } from 'node:stream/promises';
import { RAIZ, cargarEnv, composeProceso, esperarFin, fallar, marcaDeTiempo, pg, serviciosActivos, tamano } from './_comun.js';

cargarEnv();
const { usuario, base } = pg();
const activos = serviciosActivos();
if (!activos.includes('db')) fallar('La base no está arriba. Ejecuta primero: npm run levantar');

const carpeta = path.join(RAIZ, 'respaldos');
fs.mkdirSync(carpeta, { recursive: true });
const marca = marcaDeTiempo();
const archivoBase = path.join(carpeta, `${marca}.sql.gz`);
const archivoFotos = path.join(carpeta, `${marca}-fotos.tar.gz`);

/** Ejecuta un comando de compose y guarda su salida estándar en `destino` (opcionalmente comprimida). */
async function volcar(args, destino, comprimir) {
  const proceso = composeProceso(args, ['ignore', 'pipe', 'inherit']);
  const pasos = [proceso.stdout, ...(comprimir ? [zlib.createGzip({ level: 9 })] : []), fs.createWriteStream(destino)];
  try {
    const [, codigo] = await Promise.all([pipeline(...pasos), esperarFin(proceso)]);
    if (codigo !== 0) throw new Error(`terminó con código ${codigo}`);
  } catch (e) {
    fs.rmSync(destino, { force: true });
    fallar(`No se pudo crear ${path.relative(RAIZ, destino)}: ${e.message}`);
  }
}

console.log(`▶ Respaldando la base "${base}"…`);
await volcar(['exec', '-T', 'db', 'pg_dump', '-U', usuario, '-d', base, '--no-owner', '--no-privileges'], archivoBase, true);
console.log(`✔ ${path.relative(RAIZ, archivoBase)}  (${tamano(archivoBase)})`);

if (!process.argv.includes('--sin-fotos')) {
  console.log('▶ Respaldando las fotos…');
  const servicioApp = ['app', 'app-dev'].find((s) => activos.includes(s));
  const tar = ['tar', 'czf', '-', '-C', '/app/almacen/fotos', '.'];
  // Con la app arriba se lee de ella; si no, de un contenedor temporal con el mismo volumen.
  const args = servicioApp ? ['exec', '-T', servicioApp, ...tar] : ['run', '--rm', '--no-deps', '-T', 'app', ...tar];
  await volcar(args, archivoFotos, false);
  console.log(`✔ ${path.relative(RAIZ, archivoFotos)}  (${tamano(archivoFotos)})`);
}

console.log('\nGuarda una copia de respaldos/ FUERA de este equipo (USB, nube). Programarlo diario: docs/despliegue.md §6.');
