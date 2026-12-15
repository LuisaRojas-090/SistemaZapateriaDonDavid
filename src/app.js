// Ensamble de Express: seguridad, cuerpo, estáticos, vistas, sesión, rutas y errores.
// No arranca el servidor (eso es servidor.js), para poder probarlo con supertest.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import express from 'express';
import { montarRutas, PREFIJO_API } from './presentacion/rutas/index.js';
import { manejadorErrores, noEncontrado } from './presentacion/middlewares/errores.js';
import { crearSeguridad } from './presentacion/middlewares/seguridad.js';
import { crearRegistroPeticiones, crearRegistroErrores } from './presentacion/middlewares/registro-peticiones.js';
import { armarContexto } from './aplicacion/comun/contexto.js';

// La CSP vive en seguridad.js (backend/09, sin cambios: DB-11); se reexporta para quien la importaba de aquí.
export { directivasCsp } from './presentacion/middlewares/seguridad.js';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(SRC, '..');
const PRESENTACION = path.join(SRC, 'presentacion');

/**
 * Middleware de sesión publicado por Autenticación (src/presentacion/middlewares/sesion.js).
 * Contrato: `export function crearMiddlewareSesion({ entorno, contenedor })` → middleware o arreglo
 * de middlewares que dejan `req.session`, `req.contexto` y `res.locals.sesion`.
 * Mientras no exista, se usa un sustituto sin sesión.
 */
async function middlewareSesion(deps) {
  const archivo = path.join(PRESENTACION, 'middlewares', 'sesion.js');
  if (fs.existsSync(archivo)) {
    const modulo = await import(pathToFileURL(archivo).href);
    if (typeof modulo.crearMiddlewareSesion === 'function') return modulo.crearMiddlewareSesion(deps);
  }
  return (req, res, next) => {
    req.contexto = armarContexto(null);
    res.locals.sesion = null;
    res.locals.contexto = req.contexto;
    next();
  };
}

/**
 * @param {{ contenedor: import('./aplicacion/puertos/index.js').Contenedor, entorno: ReturnType<import('./configuracion/entorno.js').leerEntorno> }} deps
 * @param {{ directorioModulos?: string }} [opciones] solo pruebas: otra carpeta de módulos
 * @returns {Promise<import('express').Express>}
 */
export async function crearApp(deps, { directorioModulos } = {}) {
  const { entorno } = deps;
  const app = express();
  app.disable('x-powered-by');
  // DETRAS_DE_PROXY=1 (por omisión, igual que antes: solo en producción): IP real para los límites y cookie Secure.
  if (entorno.detrasDeProxy ?? entorno.produccion) app.set('trust proxy', 1);

  // Seguridad y registro (backend/09): registro primero (mide todo), luego cabeceras, CORS y límite de la
  // API, y la protección por origen (CSRF) antes de leer el cuerpo.
  const seguridad = crearSeguridad(entorno);
  app.use(crearRegistroPeticiones({ silencioso: entorno.nodeEnv === 'test' }));
  app.use(seguridad.cabeceras);
  app.use(PREFIJO_API, seguridad.cors, seguridad.limiteApi);
  app.use(seguridad.origen);
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));
  app.use(seguridad.cuerpoDemasiadoGrande);

  // Archivos estáticos (sin CDN, §2)
  const estaticos = { fallthrough: true, index: false, maxAge: entorno.produccion ? '7d' : 0 };
  app.use('/vendor/bootstrap', express.static(path.join(RAIZ, 'node_modules', 'bootstrap', 'dist'), estaticos));
  app.use('/vendor/animate', express.static(path.join(RAIZ, 'node_modules', 'animate.css'), estaticos));
  app.use('/js/dominio', express.static(path.join(SRC, 'dominio'), { ...estaticos, maxAge: 0 }));
  app.use('/fotos', express.static(entorno.rutaFotos, estaticos));
  app.use(express.static(path.join(PRESENTACION, 'publico'), { ...estaticos, maxAge: 0 }));

  // Vistas EJS. `views` es un arreglo a propósito (P-2, D-23): EJS solo busca un include en la carpeta
  // de vistas cuando la recibe como arreglo, así `include('componentes/x', …)` funciona desde cualquier
  // profundidad. Las rutas relativas (`../componentes/x`) se resuelven primero y siguen funcionando.
  // Nota: `app.set('view options', …)` no sirve para esto; ni Express 4 ni EJS 7 leen esa opción.
  app.set('views', [path.join(PRESENTACION, 'vistas')]);
  app.set('view engine', 'ejs');
  app.locals.produccion = entorno.produccion;
  app.locals.version = entorno.version;

  app.use(await middlewareSesion(deps));
  await montarRutas(app, deps, directorioModulos ? { directorio: directorioModulos } : {});

  app.use(noEncontrado);
  app.use(
    manejadorErrores({
      produccion: entorno.produccion,
      ...(entorno.nodeEnv === 'test' ? {} : { registrar: crearRegistroErrores() }),
    }),
  );
  return app;
}
