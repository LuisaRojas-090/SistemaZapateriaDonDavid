// Servidor real por archivo de prueba (agente 14 QA).
// Cada archivo e2e levanta `node src/servidor.js` en modo simulado con un archivo de datos NUEVO, así que parte
// siempre de la semilla (equivale a `npm run datos:reiniciar` antes de cada archivo, sin tocar datos/simulado.json).
// Variables solo de prueba: no son secretos ni se usan fuera de esta suite.
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
export const CONTRASENA_SEMILLA_E2E = 'semilla-e2e-01';
export const CONTRASENA_NUEVA_E2E = 'qa-e2e-2026';
export const WHATSAPP_GENERAL_E2E = '4181234567';

async function puertoLibre() {
  return new Promise((resolver, rechazar) => {
    const s = net.createServer();
    s.unref();
    s.on('error', rechazar);
    s.listen(0, 'localhost', () => {
      const { port } = s.address();
      s.close(() => resolver(port));
    });
  });
}

async function esperarSalud(url, proceso, salida, limiteMs = 30000) {
  const inicio = Date.now();
  while (Date.now() - inicio < limiteMs) {
    if (proceso.exitCode !== null) throw new Error(`El servidor terminó al arrancar:\n${salida.join('')}`);
    try {
      const r = await fetch(`${url}/api/v1/salud`);
      if (r.ok) return;
    } catch {
      /* aún no escucha */
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`El servidor no respondió en ${limiteMs} ms:\n${salida.join('')}`);
}

/**
 * Modo "entorno desplegado" (backend/11, scripts/verificar-despliegue.js). Solo se activa con E2E_URL_BASE:
 * no arranca nada; antes de cada archivo ejecuta E2E_REINICIAR_CMD (vuelve a sembrar la base con
 * CONTRASENA_SEMILLA_E2E) para partir de la semilla, igual que el servidor propio. Correr con --workers=1.
 * El reloj desplazable no existe aquí: los archivos que lo usan no aplican a este modo.
 */
async function usarEntornoExterno(opciones) {
  if (opciones.entorno && Object.keys(opciones.entorno).length) {
    throw new Error('Este archivo necesita variables propias del servidor: no aplica con E2E_URL_BASE.');
  }
  const url = process.env.E2E_URL_BASE.replace(/\/+$/, '');
  if (process.env.E2E_REINICIAR_CMD) {
    const { execSync } = await import('node:child_process');
    execSync(process.env.E2E_REINICIAR_CMD, { cwd: RAIZ, stdio: 'pipe' });
  }
  const r = await fetch(`${url}/api/v1/salud`).catch((e) => ({ ok: false, status: e.message }));
  if (!r.ok) throw new Error(`El entorno ${url} no está sano (salud: ${r.status}).`);
  const sinReloj = () => Promise.reject(new Error('avanzarReloj no está disponible con E2E_URL_BASE.'));
  return {
    url,
    puerto: Number(new URL(url).port) || 80,
    salida: [],
    dir: null,
    contrasenas: new Map([
      ['admin', CONTRASENA_SEMILLA_E2E],
      ['encargado', CONTRASENA_SEMILLA_E2E],
      ['vendedor', CONTRASENA_SEMILLA_E2E],
    ]),
    temporales: new Set(['admin', 'encargado', 'vendedor']),
    avanzarReloj: sinReloj,
    restablecerReloj: sinReloj,
    async cerrar() {},
  };
}

/**
 * Modo PostgreSQL (frontend/15, integración). Solo con E2E_MODO_DATOS=postgres: el servidor propio de cada
 * archivo arranca con MODO_DATOS=postgres contra E2E_DATABASE_URL (por omisión DATABASE_URL_PRUEBAS de .env),
 * después de reiniciar esa base (esquema nuevo + migraciones + semilla con CONTRASENA_SEMILLA_E2E). Es el
 * equivalente de "archivo JSON nuevo" del simulado. Hay una sola base: playwright.config.js pasa a 1 trabajador.
 * Por seguridad, el nombre de la base debe contener "prueba", "test" o "e2e" (se borra entera).
 * @returns {Promise<Record<string,string>>} variables de base para el servidor
 */
async function prepararPostgres() {
  let url = process.env.E2E_DATABASE_URL;
  if (!url) {
    const { default: dotenv } = await import('dotenv');
    const archivo = path.join(RAIZ, '.env');
    const valores = fs.existsSync(archivo) ? dotenv.parse(fs.readFileSync(archivo)) : {};
    url = process.env.DATABASE_URL_PRUEBAS || valores.DATABASE_URL_PRUEBAS;
  }
  if (!url) throw new Error('E2E_MODO_DATOS=postgres necesita E2E_DATABASE_URL o DATABASE_URL_PRUEBAS en .env.');
  const nombre = decodeURIComponent(new URL(url).pathname.replace(/^\//, ''));
  if (!/prueba|test|e2e/i.test(nombre)) {
    throw new Error(`La base "${nombre}" no parece de pruebas (debe contener "prueba", "test" o "e2e"): no se borra.`);
  }
  const { reiniciarBase } = await import(pathToFileURL(path.join(RAIZ, 'db/reiniciar.js')).href);
  await reiniciarBase({
    databaseUrl: url,
    entorno: { NODE_ENV: 'development', CONTRASENA_SEMILLA: CONTRASENA_SEMILLA_E2E },
    registro: { log() {} },
  });
  return { MODO_DATOS: 'postgres', DATABASE_URL: url };
}

export const MODO_E2E = (process.env.E2E_MODO_DATOS || 'simulado').trim().toLowerCase();

/**
 * Arranca un servidor con la semilla. Devuelve { url, puerto, avanzarReloj(ms), cerrar(), salida, contrasenas }.
 * @param {{ entorno?: Record<string,string> }} [opciones]
 */
export async function arrancarServidor(opciones = {}) {
  if (process.env.E2E_URL_BASE) return usarEntornoExterno(opciones);
  const base = MODO_E2E === 'postgres' ? await prepararPostgres() : { MODO_DATOS: 'simulado' };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dd-e2e-'));
  const puerto = await puertoLibre();
  const salida = [];
  const precarga = pathToFileURL(path.join(RAIZ, 'pruebas/e2e/soporte/reloj-desplazable.mjs')).href;
  const proceso = spawn(process.execPath, ['--import', precarga, 'src/servidor.js'], {
    cwd: RAIZ,
    stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    env: {
      ...process.env,
      NODE_ENV: 'development',
      ...base,
      PUERTO: String(puerto),
      SECRETO_SESION: crypto.randomBytes(24).toString('hex'),
      CONTRASENA_SEMILLA: CONTRASENA_SEMILLA_E2E,
      WHATSAPP_GENERAL: WHATSAPP_GENERAL_E2E,
      RUTA_DATOS: path.join(dir, 'simulado.json'),
      RUTA_FOTOS: path.join(dir, 'fotos'),
      ...(opciones.entorno || {}),
    },
  });
  proceso.stdout.on('data', (d) => salida.push(String(d)));
  proceso.stderr.on('data', (d) => salida.push(String(d)));
  const url = `http://localhost:${puerto}`;
  await esperarSalud(url, proceso, salida);

  let siguienteId = 1;
  const pendientes = new Map();
  proceso.on('message', (m) => {
    const r = pendientes.get(m?.id);
    if (r) {
      pendientes.delete(m.id);
      r();
    }
  });
  const enviar = (mensaje) =>
    new Promise((resolver) => {
      const id = siguienteId++;
      pendientes.set(id, resolver);
      proceso.send({ ...mensaje, id });
    });

  return {
    url,
    puerto,
    salida,
    dir,
    /** Contraseña vigente por usuario (las semilla empiezan temporales). */
    contrasenas: new Map([
      ['admin', CONTRASENA_SEMILLA_E2E],
      ['encargado', CONTRASENA_SEMILLA_E2E],
      ['vendedor', CONTRASENA_SEMILLA_E2E],
    ]),
    temporales: new Set(['admin', 'encargado', 'vendedor']),
    avanzarReloj: (ms) => enviar({ tipo: 'avanzar', ms }),
    restablecerReloj: () => enviar({ tipo: 'restablecer' }),
    async cerrar() {
      if (proceso.exitCode === null) {
        proceso.kill();
        await new Promise((r) => {
          const t = setTimeout(r, 3000);
          proceso.once('exit', () => {
            clearTimeout(t);
            r();
          });
        });
      }
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}
