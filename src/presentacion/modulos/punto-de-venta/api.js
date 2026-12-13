// API de Punto de venta (docs/contratos/api.md §4.5). Montada en /api/v1.
// Las guardias deciden 401/403 antes de trabajar; los casos de uso vuelven a validar el permiso.
import { consultarProductosParaVenta, listarVentas, registrarVenta } from '../../../aplicacion/casos-uso/punto-de-venta/index.js';
import { requierePantalla } from '../../middlewares/guardias.js';

/** Express 4 no atrapa rechazos de manejadores async. */
const manejar = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const SIN_CACHE = 'no-store';

export default function rutasApiPuntoDeVenta(router, { contenedor }) {
  // Todo el personal. Encargado y vendedor: solo su sucursal de trabajo (otra → 403).
  router.get(
    '/punto-de-venta/productos',
    requierePantalla('punto-de-venta'),
    manejar(async (req, res) => {
      const { sucursal, productos, marcas } = await consultarProductosParaVenta(contenedor, req.contexto, req.query?.sucursal);
      res.set('Cache-Control', SIN_CACHE).json({ sucursal, productos, marcas });
    }),
  );

  // 201 venta nueva · 200 si el idOperacion ya se había aplicado (misma venta).
  router.post(
    '/ventas',
    requierePantalla('punto-de-venta'),
    manejar(async (req, res) => {
      const { venta, repetida } = await registrarVenta(contenedor, req.contexto, req.body ?? {});
      res.status(repetida ? 200 : 201).set('Cache-Control', SIN_CACHE).json({ venta });
    }),
  );

  // Admin y encargado (los mismos que ven Informes).
  router.get(
    '/ventas',
    requierePantalla('informes'),
    manejar(async (req, res) => {
      const { desde, hasta, sucursal } = req.query ?? {};
      res.set('Cache-Control', SIN_CACHE).json(await listarVentas(contenedor, req.contexto, { desde, hasta, sucursal }));
    }),
  );
}
