// Ensamble de Express: seguridad, cuerpo, estáticos, vistas, sesión, rutas y errores.
// No arranca el servidor (eso es servidor.js), para poder probarlo con supertest.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import { montarRutas } from './presentacion/rutas/index.js';
import { manejadorErrores, noEncontrado } from './presentacion/middlewares/errores.js';
import { armarContexto } from './aplicacion/comun/contexto.js';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(SRC, '..');
const PRESENTACION = path.join(SRC, 'presentacion');

/** Directivas de la CSP: solo recursos propios + Google Fonts (Montserrat y Material Symbols). */
export function directivasCsp(produccion) {
  return {
    defaultSrc: ["'self'"],
    scriptSrc: ["'self'"],
    styleSrc: ["'self'", 'https://fonts.googleapis.com', "'unsafe-inline'"],
    fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
    imgSrc: ["'self'", 'data:', 'blob:'],
    // Google Fonts en connect-src (D-43, C-0): el Service Worker del panel descarga las hojas y fuentes con fetch()
    // para guardarlas en su caché; sin esto, las páginas controladas por el SW se quedan sin Montserrat ni íconos.
    connectSrc: ["'self'", 'https://fonts.googleapis.com', 'https://fonts.gstatic.com'],
    workerSrc: ["'self'"],
    manifestSrc: ["'self'"],
    objectSrc: ["'none'"],
    baseUri: ["'self'"],
    formAction: ["'self'"],
    frameAncestors: ["'none'"],
    upgradeInsecureRequests: produccion ? [] : null,
  };
}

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
  if (entorno.produccion) app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: { useDefaults: false, directives: directivasCsp(entorno.produccion) },
      strictTransportSecurity: entorno.produccion,
      crossOriginEmbedderPolicy: false,
    }),
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));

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
  app.use(manejadorErrores({ produccion: entorno.produccion }));
  return app;
}
