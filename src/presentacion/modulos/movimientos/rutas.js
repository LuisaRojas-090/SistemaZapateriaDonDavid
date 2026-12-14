// K6 Movimientos — /panel/movimientos (todo el personal, solo lectura). Los filtros F12 viajan en la URL
// (?sucursal=&empleado=&tipo=); la primera página llega incrustada y "Cargar más" pide las siguientes a la API.
import { listarMovimientos } from '../../../aplicacion/casos-uso/movimientos/index.js';
import { reglasMovimientos } from '../../../dominio/reglas-campos/filtros-panel.js';
import { requierePantalla } from '../../middlewares/guardias.js';
import { TEXTOS_K6, jsonSeguro, vistaMovimientos } from './modelos-vista.js';

const manejar = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export default function rutasMovimientos(router, { contenedor }) {
  router.get(
    '/panel/movimientos',
    requierePantalla('movimientos'),
    manejar(async (req, res) => {
      const { sucursal, empleado, tipo } = req.query ?? {};
      const r = await listarMovimientos(contenedor, req.contexto, { sucursal, empleado, tipo, pagina: 1 });
      const vista = vistaMovimientos(r);
      res.set('Cache-Control', 'no-store').render('paginas/movimientos/movimientos', {
        k6: vista,
        textosK6: TEXTOS_K6,
        reglasFiltro: reglasMovimientos,
        datosJson: jsonSeguro(vista),
      });
    }),
  );
}
