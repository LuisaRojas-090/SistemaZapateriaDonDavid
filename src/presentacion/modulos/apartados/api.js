// API de Apartados (docs/contratos/api.md §4.6). Montada en /api/v1.
// Las guardias deciden 401/403 antes de trabajar; los casos de uso vuelven a validar el permiso.
import {
  cancelarApartado,
  confirmarApartado,
  entregarApartado,
  extenderPlazo,
  listarApartados,
  listarMisApartados,
  marcarWhatsAppAbierto,
  registrarAnticipo,
  simularVencimiento,
  solicitarApartado,
} from '../../../aplicacion/casos-uso/apartados/index.js';
import { requiereCliente, requierePantalla } from '../../middlewares/guardias.js';

/** Express 4 no atrapa rechazos de manejadores async. */
const manejar = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const SIN_CACHE = 'no-store';

export default function rutasApiApartados(router, { contenedor, entorno }) {
  const produccion = Boolean(entorno?.produccion);
  const opciones = { produccion };

  router.post(
    '/apartados',
    requiereCliente,
    manejar(async (req, res) => {
      const r = await solicitarApartado(contenedor, req.contexto, req.body ?? {});
      res.status(r.duplicado ? 200 : 201).json(r);
    }),
  );

  router.get(
    '/mis-apartados',
    requiereCliente,
    manejar(async (req, res) => {
      res.set('Cache-Control', SIN_CACHE).json(await listarMisApartados(contenedor, req.contexto));
    }),
  );

  router.post(
    '/apartados/:folio/whatsapp',
    requiereCliente,
    manejar(async (req, res) => {
      res.json(await marcarWhatsAppAbierto(contenedor, req.contexto, { folio: req.params.folio }, { whatsappGeneral: entorno?.whatsappGeneral ?? '' }));
    }),
  );

  router.get(
    '/apartados',
    requierePantalla('apartados'),
    manejar(async (req, res) => {
      const { apartados } = await listarApartados(contenedor, req.contexto, req.query ?? {}, opciones);
      res.set('Cache-Control', SIN_CACHE).json({ apartados });
    }),
  );

  const accion = (ruta, casoDeUso) =>
    router.post(
      `/apartados/:folio/${ruta}`,
      requierePantalla('apartados'),
      manejar(async (req, res) => {
        res.json(await casoDeUso(contenedor, req.contexto, { ...(req.body ?? {}), folio: req.params.folio }, opciones));
      }),
    );

  accion('confirmacion', confirmarApartado);
  accion('anticipo', registrarAnticipo);
  accion('entrega', entregarApartado);
  accion('extension', extenderPlazo);
  accion('cancelacion', cancelarApartado);
  // En producción la ruta no existe (404, api.md §4.6).
  if (!produccion) accion('vencimiento-simulado', simularVencimiento);
}
