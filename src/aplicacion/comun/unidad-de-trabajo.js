// Servicio común de unidad de trabajo e idempotencia.
// Todo caso de uso que cambie más de un dato usa `ejecutar`; las acciones con `idOperacion`
// (venta, confirmación, anticipo, entrega, extensión, cancelación) usan `ejecutarIdempotente`.
import { ErrorValidacion, esErrorNegocio } from '../../dominio/errores.js';
import { esIdOperacionValido, normalizarOperacionSincronizada } from '../../dominio/entidades/operacion-sincronizada.js';

/**
 * @template T
 * @param {{ unidadDeTrabajo: import('../puertos/unidad-de-trabajo.js').UnidadDeTrabajo }} contenedor
 * @param {(repos: import('../puertos/index.js').Repositorios) => Promise<T>} trabajo
 * @returns {Promise<T>}
 */
export function ejecutar(contenedor, trabajo) {
  return contenedor.unidadDeTrabajo.ejecutar(trabajo);
}

/** Respuesta guardada de una operación rechazada (forma de error de la §11). */
function detalleDeError(error) {
  return esErrorNegocio(error)
    ? error.aJSON().error
    : { tipo: 'interno', mensaje: 'Ocurrió un error inesperado. Inténtalo de nuevo.', campos: {} };
}

/**
 * Ejecuta una operación una sola vez por `idOperacion`.
 * - Si el id ya se aplicó, devuelve `{ repetida: true, resultado: 'aplicada', detalle }` sin volver a ejecutar.
 * - Si ya se rechazó, devuelve `{ repetida: true, resultado: 'rechazada', error }`.
 * - Si es nueva: ejecuta `trabajo` dentro de una unidad de trabajo y guarda el resultado
 *   (`detalle` = lo que devuelva `trabajo`, debe ser serializable a JSON).
 *   Un error de negocio se guarda como "rechazada" y se relanza; un error técnico no se guarda
 *   (la operación podrá reintentarse).
 *
 * @param {object} contenedor { unidadDeTrabajo, reloj }
 * @param {{ idOperacion: string, tipo: string, usuarioId: number|string }} operacion
 * @param {(repos) => Promise<object>} trabajo
 * @returns {Promise<{ repetida: boolean, resultado: 'aplicada'|'rechazada', detalle?: object, error?: object }>}
 * @throws {ErrorValidacion} si el idOperacion no es UUID; el error de negocio de `trabajo` si es nueva
 */
export async function ejecutarIdempotente(contenedor, { idOperacion, tipo, usuarioId }, trabajo) {
  if (!esIdOperacionValido(idOperacion)) {
    throw new ErrorValidacion({ idOperacion: 'El identificador de la operación no es válido.' });
  }
  const id = idOperacion.toLowerCase();
  const registrar = (repos, resultado, detalle) =>
    repos.operaciones.registrar(
      normalizarOperacionSincronizada({ idOperacion: id, tipo, usuarioId, recibidaEn: contenedor.reloj.ahora(), resultado, detalle }),
    );
  const previa = (op) =>
    op.resultado === 'aplicada'
      ? { repetida: true, resultado: 'aplicada', detalle: op.detalle }
      : { repetida: true, resultado: 'rechazada', error: op.detalle };

  try {
    return await contenedor.unidadDeTrabajo.ejecutar(async (repos) => {
      const existente = await repos.operaciones.obtener(id);
      if (existente) return previa(existente);
      const detalle = (await trabajo(repos)) ?? null;
      await registrar(repos, 'aplicada', detalle);
      return { repetida: false, resultado: 'aplicada', detalle };
    });
  } catch (error) {
    if (!esErrorNegocio(error)) throw error;
    // La unidad se revirtió: se guarda el rechazo aparte para responder igual si se reenvía.
    await contenedor.unidadDeTrabajo.ejecutar(async (repos) => {
      if (!(await repos.operaciones.obtener(id))) await registrar(repos, 'rechazada', detalleDeError(error));
    });
    throw error;
  }
}
