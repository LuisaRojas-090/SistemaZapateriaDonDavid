// Páginas de Apartados (agente 07): P4 /apartar/:sku, P5 /mis-apartados y K4 /panel/apartados.
// Usan los mismos casos de uso que la API (api.md §5).
import { consultarApartar, listarApartados, listarMisApartados } from '../../../aplicacion/casos-uso/apartados/index.js';
import { reglasApartados } from '../../../dominio/reglas-campos/filtros-panel.js';
import * as F4 from '../../../dominio/reglas-campos/apartar.js';
import * as F7 from '../../../dominio/reglas-campos/anticipo.js';
import * as F8 from '../../../dominio/reglas-campos/entrega.js';
import { requiereCliente, requierePantalla } from '../../middlewares/guardias.js';
import { GUARDIAS_APARTAR, NOTA_K4, SUBTITULO_K4, jsonSeguro, textoAnticipo, vistaApartar } from './modelos-vista.js';

const manejar = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export default function rutasApartados(router, { contenedor, entorno }) {
  const produccion = Boolean(entorno?.produccion);

  // P4 sin modelo
  router.get('/apartar', (req, res) => {
    res.render('paginas/apartados/apartar', {
      apartar: { caso: 'sin-modelo', guardia: GUARDIAS_APARTAR['sin-modelo'], motivo: '', urlIniciarSesion: '/iniciar-sesion', urlCrearCuenta: '/crear-cuenta', producto: null, datos: null },
      F4,
      datosJson: 'null',
    });
  });

  // P4 Apartar (?suc=<sucursal>&talla=N). requiereCliente no corta (D-13): la vista pinta la tarjeta de guardia.
  router.get(
    '/apartar/:sku',
    requiereCliente,
    manejar(async (req, res) => {
      const consulta = await consultarApartar(contenedor, req.contexto, { sku: req.params.sku });
      const apartar = vistaApartar({
        consulta,
        guardia: req.guardiaCliente,
        query: req.query ?? {},
        contexto: req.contexto,
        whatsappGeneral: entorno?.whatsappGeneral ?? '',
        urlActual: req.originalUrl,
      });
      res.render('paginas/apartados/apartar', { apartar, F4, datosJson: jsonSeguro(apartar.datos) });
    }),
  );

  // P5 Mis apartados
  router.get(
    '/mis-apartados',
    requiereCliente,
    manejar(async (req, res) => {
      const g = req.guardiaCliente;
      if (g.caso === 'sin-sesion' || g.caso === 'personal') {
        return res.render('paginas/apartados/mis-apartados', { mis: { caso: g.caso, urlIniciarSesion: g.urlIniciarSesion, apartados: [], cliente: null }, textoAnticipo });
      }
      const r = await listarMisApartados(contenedor, req.contexto);
      return res.render('paginas/apartados/mis-apartados', { mis: { caso: null, ...r }, textoAnticipo });
    }),
  );

  // K4 Apartados del panel (?estado=&buscar=)
  router.get(
    '/panel/apartados',
    requierePantalla('apartados'),
    manejar(async (req, res) => {
      const r = await listarApartados(contenedor, req.contexto, req.query ?? {}, { produccion });
      res.render('paginas/apartados/panel', {
        k4: { ...r, nota: NOTA_K4, subtitulo: SUBTITULO_K4, rol: req.contexto.rol, produccion },
        reglasFiltro: reglasApartados,
        F7,
        F8,
        datosJson: jsonSeguro({ apartados: r.apartados, filtros: r.filtros, rol: req.contexto.rol }),
      });
    }),
  );
}
