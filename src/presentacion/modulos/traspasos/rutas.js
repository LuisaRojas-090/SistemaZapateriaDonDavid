// K5 Traspasos — /panel/traspasos (todo el personal). El formulario F9 y el historial los maneja
// /js/traspasos/traspasos.js con los datos incrustados; `?estado=` (F14) filtra el historial y queda en la URL.
import { listarTraspasos, prepararEnvio } from '../../../aplicacion/casos-uso/traspasos/index.js';
import * as F9 from '../../../dominio/reglas-campos/traspaso.js';
import { reglasTraspasos } from '../../../dominio/reglas-campos/filtros-panel.js';
import { requierePantalla } from '../../middlewares/guardias.js';
import { TEXTOS_K5, jsonSeguro, vistaTraspasos } from './modelos-vista.js';

const manejar = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export default function rutasTraspasos(router, { contenedor }) {
  router.get(
    '/panel/traspasos',
    requierePantalla('traspasos'),
    manejar(async (req, res) => {
      const contexto = req.contexto;
      const [envio, historial] = await Promise.all([
        prepararEnvio(contenedor, contexto),
        listarTraspasos(contenedor, contexto, { estado: req.query?.estado }),
      ]);
      const vista = vistaTraspasos({ envio, historial, contexto });
      res.set('Cache-Control', 'no-store').render('paginas/traspasos/traspasos', {
        k5: vista,
        textosK5: TEXTOS_K5,
        F9,
        reglasFiltro: reglasTraspasos,
        datosJson: jsonSeguro(vista),
      });
    }),
  );
}
