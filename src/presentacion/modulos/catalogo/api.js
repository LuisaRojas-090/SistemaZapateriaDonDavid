// API pública del catálogo (docs/contratos/api.md §4.2). Montada en /api/v1. Sin sesión.
import { consultarCatalogo, consultarDetalle, consultarFiltros } from '../../../aplicacion/casos-uso/catalogo/index.js';

export const CACHE_PUBLICO = 'public, max-age=60';

/** Express 4 no atrapa rechazos de manejadores async. */
const manejar = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export default function rutasApiCatalogo(router, { contenedor }) {
  router.get(
    '/catalogo/productos',
    manejar(async (req, res) => {
      const r = await consultarCatalogo(contenedor, req.contexto, req.query ?? {});
      res.set('Cache-Control', CACHE_PUBLICO).json(r);
    }),
  );

  router.get(
    '/catalogo/productos/:sku',
    manejar(async (req, res) => {
      const r = await consultarDetalle(contenedor, req.contexto, { sku: req.params.sku });
      res.set('Cache-Control', CACHE_PUBLICO).json(r);
    }),
  );

  router.get(
    '/catalogo/filtros',
    manejar(async (req, res) => {
      const r = await consultarFiltros(contenedor, req.contexto);
      res.set('Cache-Control', CACHE_PUBLICO).json(r);
    }),
  );
}
