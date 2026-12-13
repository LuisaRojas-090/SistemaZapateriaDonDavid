// API de Movimientos (docs/contratos/api.md §4.7). Montada en /api/v1. Solo GET: la bitácora no se edita.
import { listarMovimientos } from '../../../aplicacion/casos-uso/movimientos/index.js';
import { requierePantalla } from '../../middlewares/guardias.js';

const manejar = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export default function rutasApiMovimientos(router, { contenedor }) {
  router.get(
    '/movimientos',
    requierePantalla('movimientos'),
    manejar(async (req, res) => {
      const { sucursal, empleado, tipo, pagina } = req.query ?? {};
      const r = await listarMovimientos(contenedor, req.contexto, { sucursal, empleado, tipo, pagina });
      res.set('Cache-Control', 'no-store').json({
        movimientos: r.movimientos,
        total: r.total,
        pagina: r.pagina,
        porPagina: r.porPagina,
        hayMas: r.hayMas,
        empleados: r.empleados,
      });
    }),
  );
}
