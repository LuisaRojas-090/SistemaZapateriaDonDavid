// Cargador automático de rutas y tareas de los módulos (no se edita para agregar módulos).
//
// Por cada carpeta src/presentacion/modulos/<modulo>/:
//   rutas.js  → páginas, montadas en "/"         export default async function (router, deps) {}
//   api.js    → API, montada en "/api/v1"         export default async function (router, deps) {}
//   tareas.js → tareas programadas (D-11)         export default [{ nombre, alIniciar?, cadaMs?, ejecutar(deps) }]
// `deps` = { contenedor, entorno }. Cada archivo recibe su propio express.Router.
// Opcional en rutas.js/api.js: `export const orden = <número>` (menor se monta antes; por omisión 100).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import express from 'express';

export const DIRECTORIO_MODULOS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'modulos');
export const PREFIJO_API = '/api/v1';

/** Lista los módulos y los archivos que tiene cada uno. */
export function listarModulos(directorio = DIRECTORIO_MODULOS) {
  if (!fs.existsSync(directorio)) return [];
  return fs
    .readdirSync(directorio, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith('_') && !d.name.startsWith('.'))
    .map((d) => {
      const carpeta = path.join(directorio, d.name);
      const archivo = (nombre) => (fs.existsSync(path.join(carpeta, nombre)) ? path.join(carpeta, nombre) : null);
      return { nombre: d.name, rutas: archivo('rutas.js'), api: archivo('api.js'), tareas: archivo('tareas.js') };
    })
    .sort((a, b) => a.nombre.localeCompare(b.nombre));
}

async function importar(archivo) {
  return import(pathToFileURL(archivo).href);
}

async function crearRouters(modulos, tipo, deps) {
  const cargados = [];
  for (const m of modulos.filter((x) => x[tipo])) {
    const modulo = await importar(m[tipo]);
    if (typeof modulo.default !== 'function') {
      throw new Error(`${path.relative(process.cwd(), m[tipo])} debe exportar por omisión una función (router, deps).`);
    }
    const router = express.Router();
    await modulo.default(router, deps);
    cargados.push({ nombre: m.nombre, orden: Number(modulo.orden ?? 100), router });
  }
  return cargados.sort((a, b) => a.orden - b.orden || a.nombre.localeCompare(b.nombre));
}

const PAGINA_EN_CONSTRUCCION = `<!DOCTYPE html>
<html lang="es-MX"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Zapatería Don David · En construcción</title>
<link rel="stylesheet" href="/vendor/bootstrap/css/bootstrap.min.css"></head>
<body style="background:#F5F1E8;color:#0F2A3A;font-family:system-ui,sans-serif">
<main class="container py-5" style="max-width:40rem">
<h1 class="h3 fw-bold">Zapatería Don David</h1>
<p class="lead">En construcción.</p>
<p>El proyecto arrancó correctamente. Las pantallas se agregan como módulos en <code>src/presentacion/modulos/</code>.</p>
</main></body></html>`;

/**
 * Monta la salud, las rutas de páginas y de API de todos los módulos.
 * @param {import('express').Express} app
 * @param {{ contenedor: object, entorno: object }} deps
 * @param {{ directorio?: string }} [opciones]
 * @returns {Promise<{ paginas: string[], api: string[] }>} módulos montados
 */
export async function montarRutas(app, deps, { directorio = DIRECTORIO_MODULOS } = {}) {
  const modulos = listarModulos(directorio);

  const api = express.Router();
  api.get('/salud', async (req, res) => {
    let baseDatos = 'ok';
    try {
      if (!(await deps.contenedor.verificarConexion())) baseDatos = 'error';
    } catch {
      baseDatos = 'error';
    }
    res.status(baseDatos === 'ok' ? 200 : 503).json({ estado: baseDatos === 'ok' ? 'ok' : 'degradado', baseDatos, version: deps.entorno.version });
  });
  const routersApi = await crearRouters(modulos, 'api', deps);
  for (const r of routersApi) api.use(r.router);
  app.use(PREFIJO_API, api);

  const routersPaginas = await crearRouters(modulos, 'rutas', deps);
  for (const r of routersPaginas) app.use(r.router);

  // Mientras ningún módulo atienda la portada, se muestra "En construcción".
  app.get('/', (req, res) => res.type('html').send(PAGINA_EN_CONSTRUCCION));

  return { paginas: routersPaginas.map((r) => r.nombre), api: routersApi.map((r) => r.nombre) };
}

/**
 * Carga e inicia las tareas programadas de los módulos (las llama servidor.js, no las pruebas).
 * Una tarea que falla se registra en consola y no detiene a las demás.
 * @returns {Promise<{ tareas: string[], detener: () => void }>}
 */
export async function cargarTareas(deps, { directorio = DIRECTORIO_MODULOS, programar = setInterval, cancelar = clearInterval } = {}) {
  const temporizadores = [];
  const nombres = [];
  for (const m of listarModulos(directorio).filter((x) => x.tareas)) {
    const modulo = await importar(m.tareas);
    const lista = typeof modulo.default === 'function' ? await modulo.default(deps) : modulo.default ?? [];
    for (const tarea of lista) {
      const nombre = `${m.nombre}:${tarea.nombre}`;
      const correr = async () => {
        try {
          await tarea.ejecutar(deps);
        } catch (error) {
          console.error(`[tarea ${nombre}]`, error);
        }
      };
      nombres.push(nombre);
      if (tarea.alIniciar) await correr();
      if (tarea.cadaMs) {
        const t = programar(correr, tarea.cadaMs);
        t?.unref?.();
        temporizadores.push(t);
      }
    }
  }
  return { tareas: nombres, detener: () => temporizadores.forEach((t) => cancelar(t)) };
}
