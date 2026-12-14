// API de Sincronización (api.md §4.9, especificación §12). Montada en /api/v1.
// POST /sincronizacion: solo personal con sesión. Cada operación se aplica con la identidad de la sesión, en orden,
// con el mismo caso de uso que su ruta normal y de forma idempotente (aplicarOperaciones).
import { aplicarOperaciones } from '../../../aplicacion/casos-uso/sincronizacion/aplicarOperaciones.js';
import { requierePersonal } from '../../middlewares/guardias.js';

/** Express 4 no atrapa rechazos de manejadores async. */
const manejar = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export default function rutasApiSincronizacion(router, { contenedor, entorno }) {
  const opciones = {
    produccion: Boolean(entorno?.produccion),
    // Un error técnico en una operación no detiene el lote: se responde "rechazada · interno" y el detalle va a la consola.
    registrarError: (error) => console.error('[sincronizacion] error al aplicar una operación:', error),
  };

  router.post(
    '/sincronizacion',
    requierePersonal,
    manejar(async (req, res) => {
      const resultados = await aplicarOperaciones(contenedor, req.contexto, req.body ?? {}, opciones);
      res.status(200).set('Cache-Control', 'no-store').json(resultados);
    }),
  );
}
