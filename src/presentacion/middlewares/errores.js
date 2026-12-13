// Convierte cualquier error al formato de la §11 (API) o a la página de error (vistas de Navegación).
// Nunca envía detalles técnicos al cliente; los registra en la consola del servidor.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ErrorNegocio,
  ErrorNoEncontrado,
  ErrorValidacion,
  esErrorNegocio,
} from '../../dominio/errores.js';
import { mensaje } from '../../dominio/mensajes.js';
import { NOMBRES_ROL } from '../../dominio/entidades/usuario.js';

const VISTAS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'vistas');

/** Vista de página por tipo de error (las diseña Navegación en vistas/paginas/errores/). */
export const VISTAS_ERROR = Object.freeze({
  no_encontrado: 'paginas/errores/404',
  sin_permiso: 'paginas/errores/403',
  no_autenticado: 'paginas/errores/solo-personal',
  sesion_expirada: 'paginas/errores/solo-personal',
  interno: 'paginas/errores/500',
  validacion: 'paginas/errores/error',
  conflicto: 'paginas/errores/error',
  demasiadas_peticiones: 'paginas/errores/error',
});

const TITULOS = Object.freeze({
  no_encontrado: 'No encontramos esta página',
  sin_permiso: 'Acceso denegado',
  no_autenticado: 'Solo personal',
  sesion_expirada: 'Tu sesión expiró',
  interno: 'Algo salió mal',
  validacion: 'Revisa los datos',
  conflicto: 'No se pudo completar',
  demasiadas_peticiones: 'Demasiados intentos',
});

/** ¿La petición espera JSON? (API, o fetch que pide JSON) */
export function esPeticionApi(req) {
  return req.originalUrl.startsWith('/api/') || (req.xhr ?? false) || req.accepts(['html', 'json']) === 'json';
}

/** Lleva cualquier error a un ErrorNegocio (los desconocidos → interno 500). */
export function aErrorNegocio(error) {
  if (esErrorNegocio(error)) return error;
  if (error?.type === 'entity.parse.failed') return new ErrorValidacion({}, 'El cuerpo de la petición no es JSON válido.');
  if (error?.type === 'entity.too.large') return new ErrorValidacion({}, 'La petición es demasiado grande.');
  if (error?.name === 'MulterError') return new ErrorValidacion({ [error.field || 'foto']: mensaje('M-PR-09') }, 'M-PR-09');
  if (error?.status === 429 || error?.statusCode === 429) return new ErrorNegocio('demasiadas_peticiones', mensaje('M-AUT-02'));
  return new ErrorNegocio('interno', mensaje('M-GEN-06'));
}

/** Middleware final de "no encontrado". */
export function noEncontrado(req, res, next) {
  next(new ErrorNoEncontrado('M-GEN-09', { ruta: req.originalUrl }));
}

const existeVista = (nombre) => fs.existsSync(path.join(VISTAS, `${nombre}.ejs`));

const escapar = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function paginaMinima(estado, titulo, texto) {
  return `<!DOCTYPE html><html lang="es-MX"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapar(titulo)} · Zapatería Don David</title><link rel="stylesheet" href="/vendor/bootstrap/css/bootstrap.min.css"></head><body><main class="container py-5" style="max-width:40rem"><p class="text-secondary mb-1">Error ${estado}</p><h1 class="h3">${escapar(titulo)}</h1><p>${escapar(texto)}</p><p><a class="btn btn-dark" href="/">Ir al inicio</a> <a class="btn btn-outline-dark" href="/catalogo">Catálogo</a></p></main></body></html>`;
}

/**
 * @param {{ produccion: boolean, registrar?: (error, req) => void }} opciones
 * @returns {import('express').ErrorRequestHandler}
 */
export function manejadorErrores({ produccion = false, registrar = (error, req) => console.error(`[error] ${req.method} ${req.originalUrl}`, error) } = {}) {
  // eslint-disable-next-line no-unused-vars
  return (error, req, res, next) => {
    const negocio = aErrorNegocio(error);
    if (negocio.tipo === 'interno') registrar(error, req);
    if (res.headersSent) return next(error);

    const estado = negocio.estadoHttp;
    if (esPeticionApi(req)) {
      return res.status(estado).json(negocio.aJSON());
    }

    const titulo = TITULOS[negocio.tipo] ?? 'Algo salió mal';
    const rol = negocio.datos?.rol ?? req.contexto?.rol ?? null;
    let texto = negocio.mensaje;
    if (negocio.tipo === 'sin_permiso' && negocio.datos?.pantalla) {
      texto = `Tu rol (${NOMBRES_ROL[rol] ?? rol ?? 'sin rol'}) no tiene permiso para ver ${negocio.datos.pantalla}.`;
    }
    if (negocio.tipo === 'no_autenticado') texto = 'Esta zona es solo para el personal. Inicia sesión con una cuenta autorizada.';
    if (negocio.tipo === 'interno') texto = 'Algo salió mal. Inténtalo de nuevo.';

    const locales = {
      estado,
      titulo,
      texto,
      error: { tipo: negocio.tipo, mensaje: negocio.mensaje, campos: negocio.campos, datos: produccion ? {} : negocio.datos },
      rol,
      nombreRol: rol ? NOMBRES_ROL[rol] ?? rol : null,
      pantalla: negocio.datos?.pantalla ?? null,
      rutaSolicitada: req.originalUrl,
    };
    res.status(estado);
    const vista = VISTAS_ERROR[negocio.tipo];
    if (vista && existeVista(vista)) {
      return res.render(vista, locales, (errorVista, html) => {
        if (errorVista) {
          registrar(errorVista, req);
          return res.type('html').send(paginaMinima(estado, titulo, texto));
        }
        return res.type('html').send(html);
      });
    }
    return res.type('html').send(paginaMinima(estado, titulo, texto));
  };
}
