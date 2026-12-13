// Guardias de páginas y API (agente 04). Contrato: docs/contratos/guardias.md.
//
// Todas leen `req.contexto` (lo deja `contextoSesion` del middleware de sesión) y deciden según
// el tipo de petición: página (redirección o vista de error de 05) o API (JSON de la §11).
import { ErrorNoAutenticado, ErrorSesionExpirada, ErrorSinPermiso } from '../../dominio/errores.js';
import { mensaje } from '../../dominio/mensajes.js';
import { exigirPantalla, puede } from '../../dominio/permisos.js';
import { esPeticionApi } from './errores.js';
import { RUTA_CAMBIAR_CONTRASENA, TEXTO_CAMBIO_OBLIGATORIO } from '../../aplicacion/casos-uso/autenticacion/index.js';

export const RUTA_INICIAR_SESION = '/iniciar-sesion';

/** URL de inicio de sesión que regresa a la página pedida (solo GET) y avisa si la sesión expiró. */
export function urlIniciarSesion(req, { expirada = false } = {}) {
  const params = new URLSearchParams();
  if (expirada) params.set('expirada', '1');
  if (req.method === 'GET' && req.originalUrl && req.originalUrl !== '/') params.set('siguiente', req.originalUrl);
  const qs = params.toString();
  return qs ? `${RUTA_INICIAR_SESION}?${qs}` : RUTA_INICIAR_SESION;
}

const tieneSesion = (req) => Boolean(req.contexto?.usuario);

/** Sin sesión: página → iniciar sesión (con `siguiente`); API → 401 (o `sesion_expirada`). */
function responderSinSesion(req, res, next) {
  if (esPeticionApi(req)) return next(req.sesionExpirada ? new ErrorSesionExpirada() : new ErrorNoAutenticado());
  return res.redirect(303, urlIniciarSesion(req, { expirada: req.sesionExpirada }));
}

/** Sin sesión de personal: página → "Esta zona es solo para el personal…" (401); API → 401/403. */
function responderSoloPersonal(req, res, next) {
  if (!tieneSesion(req)) {
    if (esPeticionApi(req)) return next(req.sesionExpirada ? new ErrorSesionExpirada() : new ErrorNoAutenticado());
    if (req.sesionExpirada) return res.redirect(303, urlIniciarSesion(req, { expirada: true }));
    return next(new ErrorNoAutenticado());
  }
  // Con sesión de cliente
  if (esPeticionApi(req)) return next(new ErrorSinPermiso('M-PERM-01', { rol: req.contexto.rol }));
  return next(new ErrorNoAutenticado('M-PERM-01', { rol: req.contexto.rol }));
}

/** Cualquier usuario con sesión. */
export function requiereSesion(req, res, next) {
  if (!tieneSesion(req)) return responderSinSesion(req, res, next);
  return next();
}

/** Admin, encargado o vendedor. */
export function requierePersonal(req, res, next) {
  if (!req.contexto?.esPersonal) return responderSoloPersonal(req, res, next);
  return next();
}

/**
 * Clientes (apartar, Mis apartados). D-13: en PÁGINAS no corta la petición; solo identifica el
 * caso y lo deja en `req.guardiaCliente` / `res.locals.guardiaCliente` para que 07 pinte la tarjeta:
 *   { caso: 'sin-sesion' | 'personal' | 'bloqueado' | null, expirada, motivo, urlIniciarSesion }
 * En la API: sin sesión → 401; personal → 403. El bloqueo NO se corta aquí (Mis apartados sí se
 * puede ver bloqueado): el caso de uso de apartar lo rechaza con M-AP-06.
 */
export function requiereCliente(req, res, next) {
  const api = esPeticionApi(req);
  if (!tieneSesion(req)) {
    if (api) return responderSinSesion(req, res, next);
    return anotarCliente(req, res, next, { caso: 'sin-sesion' });
  }
  if (req.contexto.rol !== 'cliente') {
    if (api) return next(new ErrorSinPermiso('M-PERM-01', { rol: req.contexto.rol }));
    return anotarCliente(req, res, next, { caso: 'personal' });
  }
  const cliente = req.contexto.cliente;
  if (cliente?.bloqueado) return anotarCliente(req, res, next, { caso: 'bloqueado', motivo: cliente.motivoBloqueo, bloqueado: true });
  return anotarCliente(req, res, next, { caso: null });
}

function anotarCliente(req, res, next, datos) {
  const guardia = {
    caso: datos.caso,
    expirada: Boolean(req.sesionExpirada),
    bloqueado: Boolean(datos.bloqueado),
    motivo: datos.motivo ?? '',
    urlIniciarSesion: urlIniciarSesion(req, { expirada: req.sesionExpirada }),
  };
  req.guardiaCliente = guardia;
  res.locals.guardiaCliente = guardia;
  next();
}

/**
 * Pantalla del panel por clave (`'inventario'`) o ruta (`'/panel/inventario'`), con `puedeVerPantalla`.
 * Sin sesión de personal → como `requierePersonal`; sin permiso → 403 "Acceso denegado"
 * (página de 05) o `sin_permiso` en la API.
 */
export function requierePantalla(clave) {
  return function guardiaPantalla(req, res, next) {
    if (!req.contexto?.esPersonal) return responderSoloPersonal(req, res, next);
    try {
      exigirPantalla(req.contexto.rol, clave);
    } catch (error) {
      return next(error);
    }
    return next();
  };
}

/**
 * Acción de la §4.2 con `puede(rol, accion, contexto)`.
 * @param {string} accion clave de ACCIONES (dominio/permisos.js)
 * @param {(req) => object} [obtenerContexto] datos extra: { sucursalId, origenId, destinoId, bloqueado… }
 *   Siempre se agregan `sucursalTrabajoId` (de la sesión) y `produccion`.
 */
export function requiereAccion(accion, obtenerContexto = () => ({})) {
  return function guardiaAccion(req, res, next) {
    if (!tieneSesion(req)) return responderSinSesion(req, res, next);
    let contexto;
    try {
      contexto = {
        sucursalTrabajoId: req.contexto.sucursalTrabajo?.id,
        produccion: Boolean(req.app?.locals?.produccion),
        ...obtenerContexto(req),
      };
    } catch (error) {
      return next(error);
    }
    if (!puede(req.contexto.rol, accion, contexto)) return next(new ErrorSinPermiso('M-PERM-01', { rol: req.contexto.rol, accion }));
    return next();
  };
}

/** Rutas que se permiten con contraseña temporal (además de los estáticos, montados antes). */
const PERMITIDAS_CON_TEMPORAL = [
  ['GET', RUTA_CAMBIAR_CONTRASENA],
  ['POST', RUTA_CAMBIAR_CONTRASENA],
  ['POST', '/cerrar-sesion'],
  ['DELETE', '/api/v1/sesion'],
  ['PUT', '/api/v1/sesion/contrasena'],
  ['GET', '/api/v1/salud'],
];

/**
 * GLOBAL (lo monta el middleware de sesión). Con contraseña temporal no se puede abrir otra página
 * ni llamar otro endpoint: página → 303 a /cambiar-contrasena; API → 403 `sin_permiso`.
 */
export function exigirCambioContrasena(req, res, next) {
  if (!req.contexto?.debeCambiarContrasena) return next();
  const ruta = req.path.length > 1 ? req.path.replace(/\/+$/, '') : req.path;
  if (PERMITIDAS_CON_TEMPORAL.some(([m, r]) => m === req.method && r === ruta)) return next();
  if (esPeticionApi(req)) return next(new ErrorSinPermiso(TEXTO_CAMBIO_OBLIGATORIO, { debeCambiarContrasena: true }));
  return res.redirect(303, RUTA_CAMBIAR_CONTRASENA);
}

/** Texto genérico de "Inicia sesión para continuar" (M-AUT-12), por si una vista lo necesita. */
export const TEXTO_INICIA_SESION = mensaje('M-AUT-12');
