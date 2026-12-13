// API de Administración (docs/contratos/api.md §4.4). Montada en /api/v1.
// Las guardias deciden 401/403 antes de trabajar; los casos de uso vuelven a exigir el permiso (solo admin,
// salvo GET /sucursales y GET /empleados?sucursal=…, permitidos a todo el personal).
import {
  actualizarWhatsappSucursal,
  cambiarEstadoSucursal,
  crearEmpleado,
  crearSucursal,
  desbloquearCliente,
  eliminarEmpleado,
  listarClientes,
  listarEmpleados,
  listarEmpleadosDeSucursal,
  listarSucursales,
  reasignarSucursal,
  restablecerContrasena,
} from '../../../aplicacion/casos-uso/administracion/index.js';
import { ErrorValidacion } from '../../../dominio/errores.js';
import { mensaje } from '../../../dominio/mensajes.js';
import { requierePantalla, requierePersonal } from '../../middlewares/guardias.js';

/** Express 4 no atrapa rechazos de manejadores async. */
const manejar = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const SIN_CACHE = 'no-store';
const tiene = (cuerpo, campo) => Object.prototype.hasOwnProperty.call(cuerpo, campo);

export default function rutasApiAdministracion(router, { contenedor }) {
  // ── Sucursales ──────────────────────────────────────────────────────────────────────────────────────
  router.get(
    '/sucursales',
    requierePersonal,
    manejar(async (req, res) => {
      // `detalle=1` (extensión compatible, solo admin): agrega `listaModelos` para recargar K9.
      const conModelos = String(req.query?.detalle ?? '') === '1';
      res.set('Cache-Control', SIN_CACHE).json(await listarSucursales(contenedor, req.contexto, { activas: req.query?.activas, conModelos }));
    }),
  );

  router.post(
    '/sucursales',
    requierePantalla('sucursales'),
    manejar(async (req, res) => {
      res.status(201).json(await crearSucursal(contenedor, req.contexto, req.body ?? {}));
    }),
  );

  // `{ activa }` o `{ whatsapp }` (si llegan los dos se aplican ambos).
  router.patch(
    '/sucursales/:id',
    requierePantalla('sucursales'),
    manejar(async (req, res) => {
      const cuerpo = req.body ?? {};
      if (!tiene(cuerpo, 'activa') && !tiene(cuerpo, 'whatsapp')) {
        throw new ErrorValidacion({ activa: mensaje('M-GEN-01') }, 'Envía "activa" o "whatsapp".');
      }
      let r;
      if (tiene(cuerpo, 'whatsapp')) r = await actualizarWhatsappSucursal(contenedor, req.contexto, { id: req.params.id, whatsapp: cuerpo.whatsapp });
      if (tiene(cuerpo, 'activa')) r = await cambiarEstadoSucursal(contenedor, req.contexto, { id: req.params.id, activa: cuerpo.activa });
      res.json(r);
    }),
  );

  // ── Empleados ───────────────────────────────────────────────────────────────────────────────────────
  router.get(
    '/empleados',
    requierePersonal,
    manejar(async (req, res) => {
      const sucursal = req.query?.sucursal;
      const r =
        sucursal !== undefined && sucursal !== ''
          ? await listarEmpleadosDeSucursal(contenedor, req.contexto, { sucursalId: sucursal })
          : await listarEmpleados(contenedor, req.contexto);
      res.set('Cache-Control', SIN_CACHE).json(r);
    }),
  );

  router.post(
    '/empleados',
    requierePantalla('empleados'),
    manejar(async (req, res) => {
      const r = await crearEmpleado(contenedor, req.contexto, req.body ?? {});
      // La contraseña temporal se envía una sola vez: que nadie la guarde en caché.
      res.status(201).set('Cache-Control', SIN_CACHE).json(r);
    }),
  );

  router.patch(
    '/empleados/:usuario',
    requierePantalla('empleados'),
    manejar(async (req, res) => {
      res.json(await reasignarSucursal(contenedor, req.contexto, { usuario: req.params.usuario, sucursalId: req.body?.sucursalId }));
    }),
  );

  router.delete(
    '/empleados/:usuario',
    requierePantalla('empleados'),
    manejar(async (req, res) => {
      await eliminarEmpleado(contenedor, req.contexto, { usuario: req.params.usuario });
      res.status(204).end();
    }),
  );

  // Empleado o cliente; el caso de uso exige la acción que corresponde (solo admin).
  router.post(
    '/usuarios/:usuario/contrasena-temporal',
    requierePersonal,
    manejar(async (req, res) => {
      const r = await restablecerContrasena(contenedor, req.contexto, { usuario: req.params.usuario });
      res.set('Cache-Control', SIN_CACHE).json({ contrasenaTemporal: r.contrasenaTemporal, usuario: r.usuario, nombre: r.nombre, rol: r.rol });
    }),
  );

  // ── Clientes ────────────────────────────────────────────────────────────────────────────────────────
  router.get(
    '/clientes',
    requierePantalla('clientes'),
    manejar(async (req, res) => {
      const { clientes } = await listarClientes(contenedor, req.contexto, { buscar: req.query?.buscar });
      res.set('Cache-Control', SIN_CACHE).json({ clientes });
    }),
  );

  router.post(
    '/clientes/:usuario/desbloqueo',
    requierePantalla('clientes'),
    manejar(async (req, res) => {
      res.json(await desbloquearCliente(contenedor, req.contexto, { usuario: req.params.usuario }));
    }),
  );
}
