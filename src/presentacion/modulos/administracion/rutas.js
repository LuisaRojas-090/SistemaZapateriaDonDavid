// Páginas de Administración (agente 09): K9 /panel/sucursales, K8 /panel/empleados y K7 /panel/clientes.
// Solo el admin (requierePantalla). Los datos salen de los MISMOS casos de uso que la API; la lista la pinta el
// navegador (/js/administracion/*.js) con los datos incrustados y se recarga con la API tras cada acción.
import { listarClientes, listarEmpleados, listarSucursales } from '../../../aplicacion/casos-uso/administracion/index.js';
import * as F10 from '../../../dominio/reglas-campos/sucursal.js';
import * as F11 from '../../../dominio/reglas-campos/empleado.js';
import { reglasClientes } from '../../../dominio/reglas-campos/filtros-panel.js';
import { requierePantalla } from '../../middlewares/guardias.js';
import { TEXTOS_K7, TEXTOS_K8, TEXTOS_K9, jsonSeguro, vistaClientes, vistaEmpleados, vistaSucursales } from './modelos-vista.js';

const manejar = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const SIN_CACHE = 'no-store';

export default function rutasAdministracion(router, { contenedor }) {
  router.get(
    '/panel/sucursales',
    requierePantalla('sucursales'),
    manejar(async (req, res) => {
      const { sucursales } = await listarSucursales(contenedor, req.contexto, { conModelos: true });
      res.set('Cache-Control', SIN_CACHE).render('paginas/administracion/sucursales', {
        k9: { textos: TEXTOS_K9 },
        F10,
        datosJson: jsonSeguro(vistaSucursales({ sucursales })),
      });
    }),
  );

  router.get(
    '/panel/empleados',
    requierePantalla('empleados'),
    manejar(async (req, res) => {
      const [{ empleados }, sucursales] = await Promise.all([listarEmpleados(contenedor, req.contexto), contenedor.repos.sucursales.listar()]);
      res.set('Cache-Control', SIN_CACHE).render('paginas/administracion/empleados', {
        k8: { textos: TEXTOS_K8 },
        F11,
        contextoF11: { sucursales },
        datosJson: jsonSeguro(vistaEmpleados({ empleados, sucursales, contexto: req.contexto })),
      });
    }),
  );

  router.get(
    '/panel/clientes',
    requierePantalla('clientes'),
    manejar(async (req, res) => {
      const buscar = typeof req.query?.buscar === 'string' ? req.query.buscar : '';
      const { clientes, total } = await listarClientes(contenedor, req.contexto, { buscar });
      res.set('Cache-Control', SIN_CACHE).render('paginas/administracion/clientes', {
        k7: { textos: TEXTOS_K7, buscar },
        reglasBuscar: reglasClientes,
        datosJson: jsonSeguro(vistaClientes({ clientes, total, buscar })),
      });
    }),
  );
}
