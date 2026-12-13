// K3 Punto de venta — /panel/punto-de-venta (todo el personal). La rejilla, el ticket y el cobro los maneja
// /js/punto-de-venta/punto-de-venta.js con los datos incrustados; los controles salen de las reglas F13 del dominio.
import { consultarProductosParaVenta } from '../../../aplicacion/casos-uso/punto-de-venta/index.js';
import { ErrorNoEncontrado } from '../../../dominio/errores.js';
import * as F13 from '../../../dominio/reglas-campos/punto-de-venta.js';
import { requierePantalla } from '../../middlewares/guardias.js';
import { TEXTOS_K3, jsonSeguro, vistaPuntoDeVenta } from './modelos-vista.js';

const manejar = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export default function rutasPuntoDeVenta(router, { contenedor }) {
  router.get(
    '/panel/punto-de-venta',
    requierePantalla('punto-de-venta'),
    manejar(async (req, res) => {
      const contexto = req.contexto;
      // ?sucursal=<id> solo lo elige el admin; uno desconocido o inactivo se ignora (se usa la principal).
      const pedida = contexto.rol === 'admin' ? req.query?.sucursal : undefined;
      let datos;
      try {
        datos = await consultarProductosParaVenta(contenedor, contexto, pedida);
      } catch (error) {
        if (!(error instanceof ErrorNoEncontrado) || pedida === undefined) throw error;
        datos = await consultarProductosParaVenta(contenedor, contexto, undefined);
      }
      const vista = vistaPuntoDeVenta({ datos, contexto });
      res.set('Cache-Control', 'no-store').render('paginas/punto-de-venta/punto-de-venta', {
        k3: vista,
        textosK3: TEXTOS_K3,
        F13,
        datosJson: jsonSeguro(vista),
      });
    }),
  );
}
