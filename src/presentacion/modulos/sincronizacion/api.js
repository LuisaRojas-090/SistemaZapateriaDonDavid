// API de Sincronización (api.md §4.9, especificación §12). Montada en /api/v1.
// POST /sincronizacion: solo personal con sesión. Cada operación se aplica con la identidad de la sesión, en orden,
// con el mismo caso de uso que su ruta normal y de forma idempotente (aplicarOperaciones).
import { aplicarOperaciones } from '../../../aplicacion/casos-uso/sincronizacion/aplicarOperaciones.js';
import { requierePersonal } from '../../middlewares/guardias.js';

/** Express 4 no atrapa rechazos de manejadores async. */
const manejar = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

/** Tamaño máximo de una petición de sincronización (backend/08): un lote de 50 operaciones cabe con holgura. */
export const MAXIMO_BYTES_LOTE = 200 * 1024;
export const TEXTO_LOTE_PESADO = 'La petición de sincronización es demasiado grande (máximo 200 KB). Envía menos operaciones por petición.';

/** 413 si el cuerpo pasa de 200 KB (backend/08). El analizador global de app.js admite hasta 1 MB. */
function limitarTamano(req, res, next) {
  const declarado = Number(req.headers['content-length']);
  const bytes = Number.isFinite(declarado) && declarado > 0 ? declarado : Buffer.byteLength(JSON.stringify(req.body ?? {}));
  if (bytes <= MAXIMO_BYTES_LOTE) return next();
  return res
    .status(413)
    .set('Cache-Control', 'no-store')
    .json({ error: { tipo: 'validacion', mensaje: TEXTO_LOTE_PESADO, campos: { operaciones: TEXTO_LOTE_PESADO } } });
}

export default function rutasApiSincronizacion(router, { contenedor, entorno }) {
  const opciones = {
    produccion: Boolean(entorno?.produccion),
    // Un error técnico en una operación no detiene el lote: se responde "rechazada · interno" y el detalle va a la consola.
    registrarError: (error) => console.error('[sincronizacion] error al aplicar una operación:', error),
  };

  router.post(
    '/sincronizacion',
    requierePersonal,
    limitarTamano,
    manejar(async (req, res) => {
      const resultados = await aplicarOperaciones(contenedor, req.contexto, req.body ?? {}, opciones);
      res.status(200).set('Cache-Control', 'no-store').json(resultados);
    }),
  );
}
