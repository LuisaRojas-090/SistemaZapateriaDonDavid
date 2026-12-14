// API de Informes (docs/contratos/api.md §4.8). Montada en /api/v1. Admin y encargado (guardia de la pantalla K1);
// los casos de uso vuelven a exigir el permiso y filtran por las sucursales visibles.
import { consultarReporte, consultarResumen, generarCsvReporte } from '../../../aplicacion/casos-uso/informes/index.js';
import { requierePantalla } from '../../middlewares/guardias.js';

const manejar = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const SIN_CACHE = 'no-store';

export default function rutasApiInformes(router, { contenedor }) {
  router.get(
    '/informes/resumen',
    requierePantalla('informes'),
    manejar(async (req, res) => {
      res.set('Cache-Control', SIN_CACHE).json(await consultarResumen(contenedor, req.contexto));
    }),
  );

  router.get(
    '/informes/reporte',
    requierePantalla('informes'),
    manejar(async (req, res) => {
      res.set('Cache-Control', SIN_CACHE).json(await consultarReporte(contenedor, req.contexto, req.query?.periodo));
    }),
  );

  router.get(
    '/informes/reporte.csv',
    requierePantalla('informes'),
    manejar(async (req, res) => {
      const { nombreArchivo, contenido } = await generarCsvReporte(contenedor, req.contexto, req.query?.periodo);
      res
        .status(200)
        .set({
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="${nombreArchivo}"`,
          'Cache-Control': SIN_CACHE,
        })
        .send(Buffer.from(contenido, 'utf8'));
    }),
  );
}
