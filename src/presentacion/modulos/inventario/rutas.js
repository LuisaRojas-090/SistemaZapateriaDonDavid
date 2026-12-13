// K2 Inventario — /panel/inventario (admin, encargado). La lista y el modal F5 los maneja /js/inventario/panel.js
// con los datos incrustados; el servidor pinta los controles del formulario con las reglas del dominio.
import { listarInventario } from '../../../aplicacion/casos-uso/inventario/index.js';
import * as F5 from '../../../dominio/reglas-campos/producto.js';
import { reglasInventario } from '../../../dominio/reglas-campos/filtros-panel.js';
import { requierePantalla } from '../../middlewares/guardias.js';
import { TEXTOS_K2, jsonSeguro, vistaInventario } from './modelos-vista.js';

const manejar = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export default function rutasInventario(router, { contenedor }) {
  router.get(
    '/panel/inventario',
    requierePantalla('inventario'),
    manejar(async (req, res) => {
      const listado = await listarInventario(contenedor, req.contexto);
      const datos = vistaInventario({ listado, contexto: req.contexto, query: req.query ?? {} });
      res.set('Cache-Control', 'no-store').render('paginas/inventario/panel', {
        k2: { ...datos, textos: TEXTOS_K2 },
        F5,
        reglasFiltro: reglasInventario,
        contextoF5: { sucursales: listado.sucursales, rol: datos.rol, sucursalTrabajo: req.contexto.sucursalTrabajo, edicion: false },
        datosJson: jsonSeguro(datos),
      });
    }),
  );
}
