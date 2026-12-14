// Traducción de errores de PostgreSQL a errores del dominio (dueño: backend/02).
// Regla: el texto original de PostgreSQL NUNCA llega al cliente. Solo va a la consola del servidor
// (como `cause` del error traducido) para diagnóstico.
import {
  ErrorConflicto,
  ErrorNegocio,
  ErrorNoEncontrado,
  ErrorValidacion,
} from '../../dominio/errores.js';
import { mensaje } from '../../dominio/mensajes.js';

/** Códigos SQLSTATE que usa la infraestructura. */
export const SQLSTATE = Object.freeze({
  unico: '23505',
  llaveForanea: '23503',
  check: '23514',
  noNulo: '23502',
  textoInvalido: '22P02',
  fueraDeRango: '22003',
  textoLargo: '22001',
  serializacion: '40001',
  interbloqueo: '40P01',
  tiempoAgotado: '57014',
});

/** Errores que la unidad de trabajo reintenta una vez (la transacción completa). */
export const REINTENTABLES = Object.freeze([SQLSTATE.serializacion, SQLSTATE.interbloqueo]);

/**
 * Error técnico de la base (conexión caída, tiempo agotado, SQL inválido…).
 * NO es un ErrorNegocio a propósito: así el manejador responde 500 con M-GEN-06 y
 * `ejecutarIdempotente` no lo guarda como "rechazada" (la operación se puede reintentar).
 */
export class ErrorBaseDatos extends Error {
  constructor(original) {
    super(mensaje('M-GEN-06'), { cause: original });
    this.name = 'ErrorBaseDatos';
    this.tipo = 'interno';
    this.codigo = 'M-GEN-06';
    this.codigoPg = original?.code ?? null;
  }
}

const folioDuplicado = (v) => new ErrorConflicto(v ? `El folio ${v} ya existe.` : 'El folio ya existe.');
const operacionDuplicada = () => new ErrorConflicto('La operación ya se registró.');

/**
 * Restricción (nombre en PostgreSQL) → error del dominio. Los nombres los fija backend/03 siguiendo
 * la convención de docs/contratos/postgres.md §3 (`<tabla>_<columna>_key`, `<tabla>_<columna>_ci_key`
 * para índices sobre la forma normalizada, `<tabla>_<regla>_check`). Los textos son los mismos que
 * usa el modo simulado para que las respuestas sean idénticas.
 * Cada función recibe el valor duplicado (si PostgreSQL lo informa) y devuelve el error.
 * Para agregar una entrada se pide a backend/02; un repositorio también puede pasar las suyas
 * en `traducirError(error, { restricciones })`.
 * @type {Record<string, (valor: string|null) => ErrorNegocio>}
 */
export const RESTRICCIONES = {
  // usuarios / clientes (backend/04)
  usuarios_usuario_key: () => new ErrorConflicto('M-AUT-03', {}, { usuario: mensaje('M-AUT-03') }),
  usuarios_usuario_ci_key: () => new ErrorConflicto('M-AUT-03', {}, { usuario: mensaje('M-AUT-03') }),
  clientes_pkey: () => new ErrorConflicto('M-AUT-03'),
  // sucursales / productos (backend/05)
  sucursales_nombre_key: () => new ErrorConflicto('M-SU-02', {}, { nombre: mensaje('M-SU-02') }),
  sucursales_nombre_ci_key: () => new ErrorConflicto('M-SU-02', {}, { nombre: mensaje('M-SU-02') }),
  productos_pkey: (sku) => new ErrorConflicto('M-PR-11', { sku }, { sku: mensaje('M-PR-11', { sku }) }),
  existencias_pares_check: () => new ErrorConflicto('No hay existencia suficiente.'),
  // operaciones (backend/06 y 08)
  ventas_pkey: folioDuplicado,
  ventas_id_operacion_key: operacionDuplicada,
  apartados_pkey: folioDuplicado,
  traspasos_pkey: folioDuplicado,
  operaciones_pkey: operacionDuplicada,
  operaciones_id_operacion_ci_key: operacionDuplicada,
};

/** `Key (sku)=(DD-1110) already exists.` → 'DD-1110' (solo si es una sola columna). */
function valorDelDetalle(detalle) {
  const m = /^Key \(([^)]+)\)=\((.*)\)/.exec(String(detalle ?? ''));
  if (!m || m[1].includes(',')) return null;
  return m[2];
}

const aCamel = (columna) => String(columna).replace(/_([a-z0-9])/g, (_, c) => c.toUpperCase());

const esErrorDeConexion = (error) =>
  /^(08|53|57P0)/.test(error.code ?? '') ||
  ['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'ENOTFOUND', 'EPIPE'].includes(error.code) ||
  /Connection terminated|timeout exceeded when trying to connect/i.test(error.message ?? '');

/** ¿Es un error con SQLSTATE de PostgreSQL? */
export const esErrorPostgres = (error) => typeof error?.code === 'string' && /^[0-9A-Z]{5}$/.test(error.code) && 'severity' in error;

/**
 * Convierte un error de `pg` en un error del dominio (o en ErrorBaseDatos). Los errores que ya son
 * del dominio y los errores de programación (TypeError…) se devuelven tal cual.
 * @param {unknown} error
 * @param {{ restricciones?: Record<string, (valor: string|null) => ErrorNegocio> }} [opciones]
 * @returns {Error}
 */
export function traducirError(error, { restricciones = {} } = {}) {
  if (error instanceof ErrorNegocio || error instanceof ErrorBaseDatos) return error;
  if (!(error instanceof Error)) return new ErrorBaseDatos(error);
  if (esErrorDeConexion(error)) return new ErrorBaseDatos(error);
  if (!esErrorPostgres(error)) return error;

  const conCausa = (traducido) => Object.assign(traducido, { cause: error });
  const porNombre = restricciones[error.constraint] ?? RESTRICCIONES[error.constraint];
  switch (error.code) {
    case SQLSTATE.unico:
      return conCausa(porNombre ? porNombre(valorDelDetalle(error.detail)) : new ErrorConflicto('El registro ya existe.'));
    case SQLSTATE.llaveForanea:
      // Insertar/actualizar con una referencia que no existe → no encontrado.
      // Borrar algo que otros registros usan → conflicto.
      if (/is still referenced/.test(error.detail ?? '')) {
        return conCausa(new ErrorConflicto('El registro está en uso y no se puede eliminar.'));
      }
      return conCausa(new ErrorNoEncontrado('M-GEN-09'));
    case SQLSTATE.check:
      return conCausa(porNombre ? porNombre(null) : new ErrorConflicto('Los datos no cumplen una regla del sistema.'));
    case SQLSTATE.noNulo:
      return conCausa(new ErrorValidacion({ [aCamel(error.column ?? 'dato')]: mensaje('M-GEN-01') }));
    case SQLSTATE.textoInvalido:
    case SQLSTATE.fueraDeRango:
      return conCausa(new ErrorValidacion({ [aCamel(error.column ?? 'dato')]: mensaje('M-GEN-04') }));
    case SQLSTATE.textoLargo:
      return conCausa(new ErrorValidacion({ [aCamel(error.column ?? 'dato')]: 'El texto es demasiado largo.' }));
    default:
      // 40001/40P01 (si se agotó el reintento), 57014 (statement_timeout), 42xxx (SQL inválido)…
      return new ErrorBaseDatos(error);
  }
}
