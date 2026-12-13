// Middleware de sesión (agente 04). Contrato: docs/contratos/README.md §7 y docs/contratos/guardias.md.
//
// crearMiddlewareSesion({ entorno, contenedor }) devuelve, en orden:
//   1. express-session: cookie dd.sid HttpOnly, SameSite=Lax, Secure en producción, 30 min con
//      renovación (rolling), almacén contenedor.almacenSesiones o memoria.
//   2. contextoSesion: vence la sesión por inactividad (6.20), verifica que la cuenta siga activa,
//      refresca los datos del usuario y deja req.contexto, res.locals.sesion y res.locals.aviso.
//   3. exigirCambioContrasena (global): contraseña temporal → solo /cambiar-contrasena.
import session from 'express-session';
import { armarContexto } from '../../aplicacion/comun/contexto.js';
import { completarContexto, fijarCifrador } from '../../aplicacion/casos-uso/autenticacion/index.js';
import { SESION, sesionExpirada } from '../../dominio/reglas-negocio/sesion.js';
import { crearCifrador } from '../../seguridad/contrasenas.js';
import { exigirCambioContrasena } from './guardias.js';

/** Cookie no sensible que solo indica "hubo una sesión": distingue "expiró" de "nunca entró". */
export const COOKIE_MARCA = 'dd.activa';
const VIDA_MARCA_MS = 12 * 60 * 60 * 1000;

function leerCookies(req) {
  const resultado = {};
  for (const parte of String(req.headers.cookie ?? '').split(';')) {
    const i = parte.indexOf('=');
    if (i > 0) resultado[parte.slice(0, i).trim()] = parte.slice(i + 1).trim();
  }
  return resultado;
}

const promesa = (fn) => new Promise((resolver, rechazar) => fn((error) => (error ? rechazar(error) : resolver())));

function opcionesMarca(req) {
  return { httpOnly: true, sameSite: 'lax', secure: Boolean(req.app?.locals?.produccion), path: '/' };
}

/**
 * Inicia la sesión con los datos que devuelve el caso de uso (`resultado.sesion`):
 * regenera el identificador (6.20, evita fijación de sesión) y guarda.
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {{ usuario: object, sucursalTrabajoId: any }} datos
 */
export async function abrirSesion(req, res, datos, { ahora = new Date() } = {}) {
  if (!req.session) req.sessionStore.generate(req);
  await promesa((cb) => req.session.regenerate(cb));
  req.session.usuario = { ...datos.usuario };
  req.session.sucursalTrabajoId = datos.sucursalTrabajoId ?? null;
  req.session.ultimaActividad = ahora.toISOString();
  await promesa((cb) => req.session.save(cb));
  res.cookie(COOKIE_MARCA, '1', { ...opcionesMarca(req), maxAge: VIDA_MARCA_MS });
}

/** Cierra la sesión (destruye en el almacén, borra la cookie y la marca). */
export async function cerrarSesionEnPeticion(req, res) {
  if (req.session) await promesa((cb) => req.session.destroy(cb));
  res.clearCookie(SESION.nombreCookie, { path: '/' });
  res.clearCookie(COOKIE_MARCA, opcionesMarca(req));
}

/** Aviso (toast) para la siguiente página después de redirigir. Lo pinta el layout (`res.locals.aviso`). */
export function avisarTrasRedirigir(req, texto, tono = 'exito') {
  if (req.session) req.session.aviso = { texto, tono };
}

/** Vuelve a armar req.contexto tras cambiar la sesión en la misma petición (p. ej. "Trabajando en"). */
export async function recalcularContexto(req, res, contenedor) {
  const sesion = req.session?.usuario ? req.session : null;
  const sucursales = sesion ? await contenedor.repos.sucursales.listar() : [];
  const contexto = { ...completarContexto(armarContexto(sesion, sucursales), sucursales, sesion), cliente: req.contexto?.cliente };
  if (!contexto.cliente) delete contexto.cliente;
  req.contexto = contexto;
  res.locals.contexto = contexto;
  res.locals.sesion = contexto.usuario ? contexto : null;
  return contexto;
}

/**
 * contextoSesion: arma req.contexto en cada petición.
 * @param {object} contenedor
 */
export function crearContextoSesion(contenedor) {
  const { repos } = contenedor;
  return async function contextoSesion(req, res, next) {
    try {
      const ahora = contenedor.reloj.ahora();
      let expirada = false;
      let usuarioCuenta = null;

      if (req.session?.usuario) {
        if (sesionExpirada(req.session.ultimaActividad, ahora)) {
          expirada = true;
          await promesa((cb) => req.session.regenerate(cb));
        } else {
          usuarioCuenta = await repos.usuarios.obtener(req.session.usuario.id);
          if (!usuarioCuenta || !usuarioCuenta.activo) {
            // Cuenta desactivada o eliminada: se destruye la sesión y se responde como sin sesión.
            usuarioCuenta = null;
            await promesa((cb) => req.session.regenerate(cb));
            res.clearCookie(COOKIE_MARCA, opcionesMarca(req));
          } else {
            req.session.usuario = {
              id: usuarioCuenta.id,
              usuario: usuarioCuenta.usuario,
              nombre: usuarioCuenta.nombre,
              rol: usuarioCuenta.rol,
              sucursalId: usuarioCuenta.sucursalId ?? null,
              debeCambiarContrasena: Boolean(usuarioCuenta.contrasenaTemporal),
            };
            req.session.ultimaActividad = ahora.toISOString();
          }
        }
      } else if (leerCookies(req)[COOKIE_MARCA]) {
        // El navegador ya descartó dd.sid (30 min sin actividad) pero conserva la marca.
        expirada = true;
      }
      if (expirada) res.clearCookie(COOKIE_MARCA, opcionesMarca(req));

      const sesion = usuarioCuenta ? req.session : null;
      const sucursales = sesion ? await repos.sucursales.listar() : [];
      const contexto = completarContexto(armarContexto(sesion, sucursales), sucursales, sesion);
      if (usuarioCuenta?.rol === 'cliente') {
        const cliente = await repos.clientes.obtener(usuarioCuenta.id);
        contexto.cliente = { bloqueado: Boolean(cliente?.bloqueado), motivoBloqueo: cliente?.motivoBloqueo ?? '' };
      }

      req.sesionExpirada = expirada;
      req.contexto = contexto;
      res.locals.contexto = contexto;
      res.locals.sesion = contexto.usuario ? contexto : null;
      res.locals.sesionExpirada = expirada;
      if (req.session?.aviso) {
        res.locals.aviso = req.session.aviso;
        delete req.session.aviso;
      } else {
        res.locals.aviso = null;
      }
      next();
    } catch (error) {
      next(error);
    }
  };
}

/**
 * @param {{ entorno: object, contenedor: object, cifrador?: object }} deps
 * @returns {import('express').RequestHandler[]}
 */
export function crearMiddlewareSesion({ entorno, contenedor, cifrador }) {
  if (!entorno?.secretoSesion) throw new Error('Falta SECRETO_SESION: el servidor no arranca sin él.');
  // Las pruebas usan hashes de costo 4; el hash fijo (usuario inexistente) debe costar lo mismo.
  fijarCifrador(cifrador ?? crearCifrador(entorno.nodeEnv === 'test' ? { costo: 4 } : {}));

  const sesion = session({
    name: SESION.nombreCookie,
    secret: entorno.secretoSesion,
    store: contenedor.almacenSesiones ?? undefined,
    resave: false,
    saveUninitialized: false,
    rolling: true,
    proxy: entorno.produccion ? true : undefined,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: Boolean(entorno.produccion),
      maxAge: SESION.inactividadMs,
      path: '/',
    },
  });

  return [sesion, crearContextoSesion(contenedor), exigirCambioContrasena];
}
