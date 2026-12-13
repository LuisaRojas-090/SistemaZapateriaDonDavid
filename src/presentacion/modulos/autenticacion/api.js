// API de sesión y cuentas (docs/contratos/api.md §4.1). Montada en /api/v1.
import {
  cambiarContrasena,
  cambiarSucursalTrabajo,
  iniciarSesion,
  obtenerSesion,
  registrarCliente,
} from '../../../aplicacion/casos-uso/autenticacion/index.js';
import { abrirSesion, cerrarSesionEnPeticion, recalcularContexto } from '../../middlewares/sesion.js';
import { requiereSesion } from '../../middlewares/guardias.js';
import { limitadorInicioSesion } from '../../../seguridad/limitadores.js';

/** Express 4 no atrapa rechazos de manejadores async. */
const manejar = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export default function rutasApiAutenticacion(router, { contenedor }) {
  const ahora = () => contenedor.reloj.ahora();

  router.post(
    '/sesion',
    limitadorInicioSesion(contenedor),
    manejar(async (req, res) => {
      const r = await iniciarSesion(contenedor, req.contexto, req.body ?? {});
      await abrirSesion(req, res, r.sesion, { ahora: ahora() });
      res.json({ usuario: r.usuario, rol: r.rol, debeCambiarContrasena: r.debeCambiarContrasena, redireccion: r.redireccion });
    }),
  );

  router.delete(
    '/sesion',
    requiereSesion,
    manejar(async (req, res) => {
      await cerrarSesionEnPeticion(req, res);
      res.status(204).end();
    }),
  );

  router.get(
    '/sesion',
    requiereSesion,
    manejar(async (req, res) => {
      res.json(await obtenerSesion(contenedor, req.contexto));
    }),
  );

  router.put(
    '/sesion/contrasena',
    requiereSesion,
    manejar(async (req, res) => {
      const r = await cambiarContrasena(contenedor, req.contexto, req.body ?? {});
      await abrirSesion(req, res, r.sesion, { ahora: ahora() });
      res.json({ mensaje: r.mensaje, redireccion: r.redireccion });
    }),
  );

  router.put(
    '/sesion/sucursal-trabajo',
    requiereSesion,
    manejar(async (req, res) => {
      const r = await cambiarSucursalTrabajo(contenedor, req.contexto, req.body ?? {});
      req.session.sucursalTrabajoId = r.sucursalTrabajoId;
      const contexto = await recalcularContexto(req, res, contenedor);
      res.json(await obtenerSesion(contenedor, contexto));
    }),
  );

  router.post(
    '/clientes',
    manejar(async (req, res) => {
      const r = await registrarCliente(contenedor, req.contexto, req.body ?? {});
      await abrirSesion(req, res, r.sesion, { ahora: ahora() });
      res.status(201).json({ usuario: r.usuario, rol: r.rol, redireccion: r.redireccion });
    }),
  );
}
