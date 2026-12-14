// RepositorioSucursales en PostgreSQL (dueño: backend/05). Puerto: src/aplicacion/puertos/repositorio-sucursales.js.
// Contrato: pruebas/contratos/suites/sucursales.js. Consultas principales: docs/contratos/postgres.md §14.2.
//
// - Nombre único sin distinguir mayúsculas ni espacios extra: lo garantiza el índice
//   `sucursales_nombre_ci_key` (DB-10) y errores.js lo traduce a M-SU-02 en `campos.nombre`.
// - La principal no se desactiva: además del caso de uso (M-SU-03), `sucursales_principal_check`.
//   Aquí se traduce a M-SU-03 (no al mensaje genérico de un check).
// - WhatsApp: la entidad usa '' y la columna NULL.
// - Orden: principal primero y luego por nombre con `localeCompare('es-MX')`, el mismo comparador que el
//   simulado (no depende de la intercalación de la base).
import { normalizarSucursal } from '../../../dominio/entidades/sucursal.js';
import { ErrorConflicto, ErrorNoEncontrado } from '../../../dominio/errores.js';
import { mensaje } from '../../../dominio/mensajes.js';
import { aFecha, consultar, consultarUno, filaACamel } from './_comun.js';

const COLUMNAS = 'id, nombre, principal, activa, whatsapp, creada_en';
const aEntidad = (fila) => normalizarSucursal(filaACamel(fila));

/** Forma normalizada del nombre: la misma expresión que el índice único (DB-10). */
const CLAVE_NOMBRE = (columna) => `lower(regexp_replace(btrim(${columna}), '\\s+', ' ', 'g'))`;

const RESTRICCIONES = Object.freeze({
  sucursales_principal_check: () => new ErrorConflicto('M-SU-03', {}, { activa: mensaje('M-SU-03') }),
});

/** Id entero o null (un id que no es entero no existe: no se manda a la base, evita 22P02). */
export function idEntero(valor) {
  if (valor === null || valor === undefined || valor === '') return null;
  const n = Number(valor);
  return Number.isSafeInteger(n) ? n : null;
}

/** '' / undefined → NULL; si no, solo dígitos (como `digitos` del dominio). */
const whatsappONull = (valor) => {
  const d = String(valor ?? '').replace(/\D/g, '');
  return d === '' ? null : d;
};

export const ordenarSucursales = (lista) =>
  [...lista].sort((a, b) => Number(b.principal) - Number(a.principal) || a.nombre.localeCompare(b.nombre, 'es-MX'));

/**
 * @param {import('pg').Pool|import('pg').PoolClient} ejecutor
 * @param {import('./_comun.js').ContextoRepositorio} contexto
 * @returns {import('../../../aplicacion/puertos/repositorio-sucursales.js').RepositorioSucursales}
 */
export function crearRepositorioSucursales(ejecutor, { paraActualizar = '' } = {}) {
  return {
    async listar({ activas } = {}) {
      const filas = await consultar(
        ejecutor,
        `SELECT ${COLUMNAS} FROM sucursales WHERE ($1::boolean IS NOT TRUE OR activa) ORDER BY principal DESC, id`,
        [activas === true],
      );
      return ordenarSucursales(filas.map(aEntidad));
    },

    async obtener(id) {
      const n = idEntero(id);
      if (n === null) return null;
      const fila = await consultarUno(ejecutor, `SELECT ${COLUMNAS} FROM sucursales WHERE id = $1${paraActualizar}`, [n]);
      return fila ? aEntidad(fila) : null;
    },

    async buscarPorNombre(nombre) {
      const fila = await consultarUno(
        ejecutor,
        `SELECT ${COLUMNAS} FROM sucursales WHERE ${CLAVE_NOMBRE('nombre')} = ${CLAVE_NOMBRE('$1::text')}`,
        [String(nombre ?? '')],
      );
      return fila ? aEntidad(fila) : null;
    },

    async crear(datos = {}) {
      // Se normaliza primero (como el simulado) para que un duplicado llegue como *_ci_key y no como *_check.
      const s = normalizarSucursal(datos);
      const fila = await consultarUno(
        ejecutor,
        `INSERT INTO sucursales (nombre, principal, activa, whatsapp, creada_en)
         VALUES ($1, $2, $3, $4, coalesce($5::timestamptz, now()))
         RETURNING ${COLUMNAS}`,
        [s.nombre, s.principal, s.activa, whatsappONull(s.whatsapp), aFecha(s.creadaEn)],
        { restricciones: RESTRICCIONES },
      );
      return aEntidad(fila);
    },

    async actualizar(id, cambios = {}) {
      const n = idEntero(id);
      if (n === null) throw new ErrorNoEncontrado('M-GEN-09');
      // Solo cambian los campos presentes; el resto queda igual. Una sola sentencia, sin leer antes.
      const nombre = cambios.nombre === undefined ? null : normalizarSucursal({ nombre: cambios.nombre }).nombre;
      const fila = await consultarUno(
        ejecutor,
        `UPDATE sucursales
            SET nombre    = coalesce($2, nombre),
                activa    = coalesce($3, activa),
                principal = coalesce($4, principal),
                whatsapp  = CASE WHEN $5 THEN $6 ELSE whatsapp END
          WHERE id = $1
          RETURNING ${COLUMNAS}`,
        [
          n,
          nombre,
          cambios.activa === undefined ? null : Boolean(cambios.activa),
          cambios.principal === undefined ? null : Boolean(cambios.principal),
          cambios.whatsapp !== undefined,
          whatsappONull(cambios.whatsapp),
        ],
        { restricciones: RESTRICCIONES },
      );
      if (!fila) throw new ErrorNoEncontrado('M-GEN-09');
      return aEntidad(fila);
    },
  };
}
