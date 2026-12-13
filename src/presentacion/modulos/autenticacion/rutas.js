// Páginas P6 (iniciar sesión), P7 (crear cuenta), P8 (cambiar contraseña) y "Cerrar sesión".
// Los formularios usan POST tradicional (funcionan sin JS); el navegador valida antes con las mismas
// reglas F1–F3 (/js/autenticacion/formularios.js). Llaman a los MISMOS casos de uso que la API.
import { F1, F2, F3 } from '../../../dominio/reglas-campos/index.js';
import { esErrorNegocio } from '../../../dominio/errores.js';
import { mensaje } from '../../../dominio/mensajes.js';
import { pantallaInicial, rutaSiguienteSegura } from '../../../dominio/permisos.js';
import {
  cambiarContrasena,
  cerrarSesion,
  iniciarSesion,
  registrarCliente,
  RUTA_CAMBIAR_CONTRASENA,
  TEXTO_CAMBIO_OBLIGATORIO,
} from '../../../aplicacion/casos-uso/autenticacion/index.js';
import { abrirSesion, avisarTrasRedirigir, cerrarSesionEnPeticion } from '../../middlewares/sesion.js';
import { requiereSesion } from '../../middlewares/guardias.js';
import { limitadorInicioSesion } from '../../../seguridad/limitadores.js';

const VISTAS = {
  iniciar: 'paginas/autenticacion/iniciar-sesion',
  crear: 'paginas/autenticacion/crear-cuenta',
  cambiar: 'paginas/autenticacion/cambiar-contrasena',
};

const manejar = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

/** `siguiente` solo si es una ruta interna (empieza con una sola "/"). */
const siguienteDe = (req) => rutaSiguienteSegura(req.body?.siguiente ?? req.query?.siguiente) ?? '';

const conSiguiente = (ruta, siguiente) => (siguiente ? `${ruta}?siguiente=${encodeURIComponent(siguiente)}` : ruta);

/** A dónde mandar a quien ya tiene sesión. */
function destinoConSesion(contexto, siguiente) {
  if (contexto.debeCambiarContrasena) return RUTA_CAMBIAR_CONTRASENA;
  return pantallaInicial(contexto.rol, siguiente);
}

/**
 * Errores de negocio → { campos, errores } para volver a pintar el formulario.
 * El formulario repintado responde 200 a propósito: un documento 4xx hace que el navegador escriba
 * "Failed to load resource" en la consola (escenario 23). La API sí usa los códigos de la §11.
 */
function erroresDeFormulario(error) {
  if (!esErrorNegocio(error) || error.tipo === 'interno') return null;
  const campos = { ...(error.campos ?? {}) };
  const errores = Object.keys(campos).length ? [] : [error.mensaje];
  return { tipo: error.tipo, campos, errores };
}

export default function rutasAutenticacion(router, { contenedor }) {
  const ahora = () => contenedor.reloj.ahora();

  // ---------- P6 Iniciar sesión ----------
  const pintarIniciar = (req, res, { campos = {}, errores = [], valores = {} } = {}) => {
    const siguiente = siguienteDe(req);
    res.render(VISTAS.iniciar, {
      F1,
      valores,
      campos,
      errores,
      siguiente,
      expirada: req.query.expirada === '1' && req.method === 'GET',
      mensajeExpirada: mensaje('M-AUT-09'),
      urlCrearCuenta: conSiguiente('/crear-cuenta', siguiente),
    });
  };

  router.get('/iniciar-sesion', (req, res) => {
    if (req.contexto?.usuario) return res.redirect(303, destinoConSesion(req.contexto, siguienteDe(req)));
    return pintarIniciar(req, res);
  });

  router.post(
    '/iniciar-sesion',
    limitadorInicioSesion(contenedor),
    manejar(async (req, res) => {
      const r = await iniciarSesion(contenedor, req.contexto, { ...req.body, siguiente: siguienteDe(req) });
      await abrirSesion(req, res, r.sesion, { ahora: ahora() });
      res.redirect(303, r.redireccion);
    }),
    // Error de esta ruta (F1, M-AUT-01, M-AUT-10, M-AUT-02): se vuelve a pintar el formulario.
    // eslint-disable-next-line no-unused-vars
    (error, req, res, next) => {
      const f = erroresDeFormulario(error);
      if (!f) return next(error);
      res.locals.intentoFallido = true; // cuenta para el límite de intentos aunque responda 200
      return pintarIniciar(req, res, { ...f, valores: { usuario: String(req.body?.usuario ?? '') } });
    },
  );

  // ---------- P7 Crear cuenta ----------
  const pintarCrear = (req, res, { campos = {}, errores = [], valores = {} } = {}) => {
    const siguiente = siguienteDe(req);
    res.render(VISTAS.crear, {
      F2,
      valores,
      campos,
      errores,
      siguiente,
      urlIniciarSesion: conSiguiente('/iniciar-sesion', siguiente),
    });
  };

  router.get('/crear-cuenta', (req, res) => {
    if (req.contexto?.usuario) return res.redirect(303, destinoConSesion(req.contexto, siguienteDe(req)));
    return pintarCrear(req, res);
  });

  router.post(
    '/crear-cuenta',
    manejar(async (req, res) => {
      const r = await registrarCliente(contenedor, req.contexto, { ...req.body, siguiente: siguienteDe(req) });
      await abrirSesion(req, res, r.sesion, { ahora: ahora() });
      res.redirect(303, r.redireccion);
    }),
    // eslint-disable-next-line no-unused-vars
    (error, req, res, next) => {
      const f = erroresDeFormulario(error);
      if (!f) return next(error);
      const b = req.body ?? {};
      return pintarCrear(req, res, { ...f, valores: { nombre: String(b.nombre ?? ''), usuario: String(b.usuario ?? ''), telefono: String(b.telefono ?? '') } });
    },
  );

  // ---------- P8 Cambiar contraseña ----------
  const pintarCambiar = (req, res, { campos = {}, errores = [] } = {}) => {
    res.render(VISTAS.cambiar, {
      F3,
      campos,
      errores,
      obligatoria: Boolean(req.contexto.debeCambiarContrasena),
      textoObligatorio: TEXTO_CAMBIO_OBLIGATORIO,
      urlVolver: req.contexto.pantallaInicial ?? '/',
    });
  };

  router.get(RUTA_CAMBIAR_CONTRASENA, requiereSesion, (req, res) => pintarCambiar(req, res));

  router.post(
    RUTA_CAMBIAR_CONTRASENA,
    requiereSesion,
    manejar(async (req, res) => {
      const r = await cambiarContrasena(contenedor, req.contexto, req.body ?? {});
      await abrirSesion(req, res, r.sesion, { ahora: ahora() });
      avisarTrasRedirigir(req, r.mensaje, 'exito');
      res.redirect(303, r.redireccion);
    }),
    // eslint-disable-next-line no-unused-vars
    (error, req, res, next) => {
      const f = erroresDeFormulario(error);
      if (!f || f.tipo === 'no_autenticado') return next(error);
      return pintarCambiar(req, res, f);
    },
  );

  // ---------- Cerrar sesión (botón del menú, lo coloca 05) ----------
  router.post(
    '/cerrar-sesion',
    manejar(async (req, res) => {
      const r = await cerrarSesion(contenedor, req.contexto);
      await cerrarSesionEnPeticion(req, res);
      res.redirect(303, r.redireccion);
    }),
  );
}
