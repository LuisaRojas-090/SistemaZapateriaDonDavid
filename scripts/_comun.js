// Utilidades de los scripts de despliegue (backend/11). Solo módulos de Node: funcionan en un clon
// recién descargado, sin "npm install".
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const RUTA_ENV = path.join(RAIZ, '.env');

/** Lee .env (sin sobrescribir lo que ya venga del entorno). Termina con un mensaje si no existe. */
export function cargarEnv({ obligatorio = true } = {}) {
  if (!fs.existsSync(RUTA_ENV)) {
    if (!obligatorio) return;
    fallar('No existe .env. Cópialo de la plantilla y llena los secretos:\n' +
      '    cp .env.example .env        (Windows: copy .env.example .env)\n' +
      '    npm run secreto             (para SECRETO_SESION y POSTGRES_PASSWORD)');
  }
  for (const linea of fs.readFileSync(RUTA_ENV, 'utf8').split(/\r?\n/)) {
    const m = linea.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m || m[1] in process.env) continue;
    let valor = m[2];
    if (/^(['"]).*\1$/.test(valor)) valor = valor.slice(1, -1);
    process.env[m[1]] = valor;
  }
}

export const pg = () => ({
  usuario: process.env.POSTGRES_USER || 'zapateria',
  contrasena: process.env.POSTGRES_PASSWORD || process.env.PG_CONTRASENA || '',
  base: process.env.POSTGRES_DB || 'zapateria',
});

export function fallar(mensaje) {
  console.error(`✖ ${mensaje}`);
  process.exit(1);
}

/** docker compose … con la salida en la terminal. Devuelve el código de salida. */
export function compose(args, opciones = {}) {
  const r = spawnSync('docker', ['compose', ...args], { cwd: RAIZ, stdio: 'inherit', ...opciones });
  if (r.error) fallar(`No se pudo ejecutar Docker (${r.error.message}). ¿Está instalado y abierto Docker Desktop?`);
  return r.status;
}

/** docker compose … y devuelve stdout como texto ('' si falla). */
export function composeTexto(args, opciones = {}) {
  const r = spawnSync('docker', ['compose', ...args], { cwd: RAIZ, encoding: 'utf8', ...opciones });
  return r.status === 0 ? r.stdout.trim() : '';
}

/** docker compose … como proceso con tuberías (para respaldos binarios). */
export function composeProceso(args, stdio) {
  return spawn('docker', ['compose', ...args], { cwd: RAIZ, stdio });
}

export const esperarFin = (proceso) =>
  new Promise((resolver, rechazar) => {
    proceso.on('error', rechazar);
    proceso.on('close', (codigo) => resolver(codigo));
  });

/** Servicios de compose en ejecución (incluidos los del perfil desarrollo). */
export function serviciosActivos() {
  return composeTexto(['--profile', 'desarrollo', 'ps', '--status', 'running', '--services']).split(/\s+/).filter(Boolean);
}

/** Espera a que GET /api/v1/salud responda 200. */
export async function esperarSalud(url, limiteMs = 180_000) {
  const inicio = Date.now();
  let ultimo = '';
  while (Date.now() - inicio < limiteMs) {
    try {
      const r = await fetch(`${url}/api/v1/salud`, { signal: AbortSignal.timeout(5000) });
      if (r.ok) return await r.json();
      ultimo = `HTTP ${r.status}`;
    } catch (e) {
      ultimo = e.cause?.code || e.message;
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`${url}/api/v1/salud no respondió 200 en ${limiteMs / 1000} s (último: ${ultimo}).`);
}

/** AAAA-MM-DD-HHMM en la hora local del equipo. */
export function marcaDeTiempo(fecha = new Date()) {
  const d = (n) => String(n).padStart(2, '0');
  return `${fecha.getFullYear()}-${d(fecha.getMonth() + 1)}-${d(fecha.getDate())}-${d(fecha.getHours())}${d(fecha.getMinutes())}`;
}

export const tamano = (archivo) => {
  const b = fs.statSync(archivo).size;
  return b < 1024 ? `${b} B` : b < 1048576 ? `${(b / 1024).toFixed(1)} KB` : `${(b / 1048576).toFixed(1)} MB`;
};
