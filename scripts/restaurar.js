// npm run db:restaurar -- respaldos/AAAA-MM-DD-HHMM.sql.gz [--si] [--sin-fotos]   (backend/11, docs/despliegue.md §6)
// REEMPLAZA la base actual por el respaldo y, si existe AAAA-MM-DD-HHMM-fotos.tar.gz junto a él,
// también las fotos. Pide confirmación (escribir RESTAURAR) salvo con --si.
// Pasos: levanta "db" → detiene la app → borra y crea la base → carga el respaldo → fotos → arranca la app.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import zlib from 'node:zlib';
import { pipeline } from 'node:stream/promises';
import { RAIZ, cargarEnv, compose, composeProceso, esperarFin, esperarSalud, fallar, pg, serviciosActivos } from './_comun.js';

cargarEnv();
const { usuario, base } = pg();
const argumentos = process.argv.slice(2);
const archivo = argumentos.find((a) => !a.startsWith('--'));
if (!archivo) fallar('Indica el respaldo: npm run db:restaurar -- respaldos/AAAA-MM-DD-HHMM.sql.gz');
const archivoBase = path.resolve(process.cwd(), archivo);
if (!fs.existsSync(archivoBase)) fallar(`No existe ${archivo}`);
if (!archivoBase.endsWith('.sql.gz')) fallar('El respaldo de la base debe ser un archivo .sql.gz creado con npm run db:respaldar');
const archivoFotos = archivoBase.replace(/\.sql\.gz$/, '-fotos.tar.gz');
const conFotos = !argumentos.includes('--sin-fotos') && fs.existsSync(archivoFotos);

console.log(`Se va a REEMPLAZAR la base "${base}" con ${path.relative(RAIZ, archivoBase)}`);
console.log(conFotos ? `y TODAS las fotos con ${path.relative(RAIZ, archivoFotos)}.` : 'Las fotos no se tocan (no hay archivo -fotos.tar.gz junto al respaldo o se pidió --sin-fotos).');
console.log('Lo que se haya registrado después del respaldo se PIERDE. Sugerencia: npm run db:respaldar antes.');
if (!argumentos.includes('--si')) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const respuesta = await rl.question('Escribe RESTAURAR para continuar: ');
  rl.close();
  if (respuesta.trim() !== 'RESTAURAR') fallar('Cancelado: no se cambió nada.');
}

const antes = serviciosActivos();
const apps = ['app', 'app-dev'].filter((s) => antes.includes(s));
const perfil = apps.includes('app-dev') ? ['--profile', 'desarrollo'] : [];

console.log('▶ Levantando la base…');
if (compose(['up', '-d', '--wait', 'db']) !== 0) fallar('No se pudo levantar la base.');
if (apps.length) {
  console.log(`▶ Deteniendo ${apps.join(', ')} para que nadie escriba durante la restauración…`);
  compose([...perfil, 'stop', ...apps]);
}

console.log(`▶ Borrando y creando la base "${base}"…`);
const psqlAdmin = ['exec', '-T', 'db', 'psql', '-v', 'ON_ERROR_STOP=1', '-q', '-U', usuario, '-d', 'postgres'];
if (compose([...psqlAdmin, '-c', `DROP DATABASE IF EXISTS "${base}" WITH (FORCE)`, '-c', `CREATE DATABASE "${base}" OWNER "${usuario}"`]) !== 0) {
  fallar('No se pudo recrear la base.');
}

/** Envía el archivo (descomprimido si es .gz y `descomprimir`) a la entrada de un comando de compose. */
async function alimentar(args, origen, descomprimir) {
  const proceso = composeProceso(args, ['pipe', 'inherit', 'inherit']);
  const pasos = [fs.createReadStream(origen), ...(descomprimir ? [zlib.createGunzip()] : []), proceso.stdin];
  const [, codigo] = await Promise.all([pipeline(...pasos), esperarFin(proceso)]);
  if (codigo !== 0) throw new Error(`terminó con código ${codigo}`);
}

console.log('▶ Cargando el respaldo de la base…');
try {
  await alimentar(['exec', '-T', 'db', 'psql', '-v', 'ON_ERROR_STOP=1', '-q', '-U', usuario, '-d', base], archivoBase, true);
} catch (e) {
  fallar(`Falló la carga del respaldo (${e.message}). La base quedó incompleta: vuelve a ejecutar la restauración.`);
}

if (conFotos) {
  console.log('▶ Restaurando las fotos…');
  try {
    await alimentar(
      ['run', '--rm', '--no-deps', '-T', 'app', 'sh', '-c', 'find /app/almacen/fotos -mindepth 1 -delete && tar xzf - -C /app/almacen/fotos'],
      archivoFotos,
      false,
    );
  } catch (e) {
    fallar(`Falló la restauración de las fotos (${e.message}).`);
  }
}

const arrancar = apps.length ? apps : ['app'];
console.log(`▶ Arrancando ${arrancar.join(', ')}…`);
if (compose([...perfil, 'up', '-d', ...arrancar]) !== 0) fallar('No se pudo arrancar la app. Ejecuta: npm run levantar');
const puerto = arrancar.includes('app') ? process.env.PUERTO || '3000' : process.env.PUERTO_DESARROLLO || '3001';
try {
  await esperarSalud(`http://localhost:${puerto}`);
} catch (e) {
  fallar(e.message);
}
console.log('✔ Restauración terminada. La app ya responde.');
