// API de Traspasos (docs/contratos/api.md §4.7). Montada en /api/v1.
// La guardia responde 401/403 (sin sesión, cliente); la condición de 4.2 (destino u origen = sucursal de trabajo)
// la valida el caso de uso.
import { cancelarTraspaso, enviarTraspaso, listarTraspasos, recibirTraspaso } from '../../../aplicacion/casos-uso/traspasos/index.js';
import { requierePantalla } from '../../middlewares/guardias.js';

const manejar = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const SIN_CACHE = 'no-store';

export default function rutasApiTraspasos(router, { contenedor }) {
  router.get(
    '/traspasos',
    requierePantalla('traspasos'),
    manejar(async (req, res) => {
      const { traspasos, enTransito } = await listarTraspasos(contenedor, req.contexto, { estado: req.query?.estado });
      res.set('Cache-Control', SIN_CACHE).json({ traspasos, enTransito });
    }),
  );

  router.post(
    '/traspasos',
    requierePantalla('traspasos'),
    manejar(async (req, res) => {
      res.status(201).set('Cache-Control', SIN_CACHE).json(await enviarTraspaso(contenedor, req.contexto, req.body ?? {}));
    }),
  );

  router.post(
    '/traspasos/:folio/recepcion',
    requierePantalla('traspasos'),
    manejar(async (req, res) => {
      res.set('Cache-Control', SIN_CACHE).json(await recibirTraspaso(contenedor, req.contexto, req.params.folio));
    }),
  );

  router.post(
    '/traspasos/:folio/cancelacion',
    requierePantalla('traspasos'),
    manejar(async (req, res) => {
      res.set('Cache-Control', SIN_CACHE).json(await cancelarTraspaso(contenedor, req.contexto, req.params.folio));
    }),
  );
}
