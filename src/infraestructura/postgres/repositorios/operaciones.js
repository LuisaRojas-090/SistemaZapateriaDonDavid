// Repositorio de operaciones (idempotencia de la sincronización, §12) en PostgreSQL (dueño: backend/08).
// Estrategia completa: docs/contratos/postgres.md §14.5 y docs/reportes/backend-08-sincronizacion.md.
//
// El caso de uso común `ejecutarIdempotente` (aplicacion/comun/unidad-de-trabajo.js) hace, en UNA unidad de trabajo:
//   obtener(id) → si existe devuelve lo guardado; si no → trabajo(repos) → registrar(aplicada).
// y, si el trabajo falla por una regla de negocio, registra "rechazada" en OTRA unidad.
//
// Lo que agrega este repositorio para que eso sea correcto con varias conexiones a la vez:
//
// 1. BLOQUEO POR idOperacion. Dentro de una unidad de trabajo, `obtener` toma primero
//    `pg_advisory_xact_lock(CLAVE_ESPACIO, hashtext(id))` y DESPUÉS lee (sentencia nueva). Dos peticiones con el
//    mismo id quedan en fila: la segunda espera al COMMIT/ROLLBACK de la primera y su SELECT ya ve el registro
//    confirmado, así que devuelve el resultado guardado sin volver a descontar existencias ni pedir folios.
//    Es siempre el PRIMER bloqueo de la unidad (antes que apartados, existencias y folios, postgres.md §14.3),
//    y cada unidad toma uno solo: no hay ciclos. Una colisión de hashtext solo serializa dos ids distintos.
//    Se libera solo al terminar la transacción. Fuera de una unidad (`aplicarOperaciones` paso 3) no bloquea.
// 2. SEGUNDA BARRERA. Si el id no está en `operaciones` (p. ej. la limpieza de 90 días ya lo borró) pero una venta
//    o un anticipo ya lo usan (`ventas_id_operacion_key`, `anticipos_id_operacion_key`), `obtener` devuelve esa
//    operación como "aplicada" con su folio: un reenvío tardío no duplica ni responde un conflicto falso.
// 3. `registrar` no sobrescribe: un id repetido es `operaciones_pkey` → ErrorConflicto (contrato).
//    `recibida_en` va con COALESCE($n, now()) (esquema.md §4).
// 4. `limpiarAntiguas(dias = 90)` borra los registros más viejos que `dias` (no es parte del puerto; la usa la
//    tarea diaria `tareas/limpieza-operaciones.js`, con bloqueo consultivo entre instancias).
import { normalizarOperacionSincronizada } from '../../../dominio/entidades/operacion-sincronizada.js';
import { ErrorConflicto } from '../../../dominio/errores.js';
import { consultar, consultarUno, ejecutarConteo } from './_comun.js';

/** Primera llave de los bloqueos consultivos de dos claves de 32 bits por idOperacion ('OP'). */
export const CLAVE_ESPACIO_OPERACIONES = 0x4f50;
/** Días que se conservan los registros de idempotencia. */
export const DIAS_CONSERVACION = 90;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const esUuid = (v) => typeof v === 'string' && UUID.test(v);

const aEntidad = (f) =>
  normalizarOperacionSincronizada({
    idOperacion: f.id_operacion,
    tipo: f.tipo,
    usuarioId: f.usuario_id,
    recibidaEn: f.recibida_en,
    resultado: f.resultado,
    detalle: f.detalle,
  });

// Respaldo (barrera 2): la venta o el anticipo que ya usa el id, con el mismo `detalle` que guardan los casos de uso
// (venta → { folio }, entrega → { folio: AP, ventaFolio }, anticipo → { folio: AP, anticipoId }).
const SQL_RESPALDO = `
  SELECT v.id_operacion, CASE v.origen WHEN 'Apartado' THEN 'entrega' ELSE 'venta' END AS tipo,
         v.usuario_id, v.fecha AS recibida_en, 'aplicada' AS resultado,
         CASE v.origen WHEN 'Apartado' THEN jsonb_build_object('folio', v.apartado_folio, 'ventaFolio', v.folio)
                       ELSE jsonb_build_object('folio', v.folio) END AS detalle
    FROM ventas v WHERE v.id_operacion = $1
  UNION ALL
  SELECT a.id_operacion, 'anticipo', a.usuario_id, a.fecha, 'aplicada',
         jsonb_build_object('folio', a.apartado_folio, 'anticipoId', a.id)
    FROM anticipos a WHERE a.id_operacion = $1
  LIMIT 1`;

/**
 * @param {import('pg').Pool|import('pg').PoolClient} ejecutor
 * @param {import('./_comun.js').ContextoRepositorio} [contexto]
 */
export function crearRepositorioOperaciones(ejecutor, contexto = { enTransaccion: false }) {
  // Objeto sin congelar, igual que el simulado: la prueba de "error técnico" de frontend/13 sustituye `obtener`.
  return {
    /** @returns {Promise<import('../../../dominio/entidades/operacion-sincronizada.js').OperacionSincronizada|null>} */
    async obtener(idOperacion) {
      if (!esUuid(idOperacion)) return null;
      const id = idOperacion.toLowerCase();
      if (contexto.enTransaccion) {
        await consultar(ejecutor, 'SELECT pg_advisory_xact_lock($1::int, hashtext($2))', [CLAVE_ESPACIO_OPERACIONES, id]);
      }
      const fila =
        (await consultarUno(ejecutor, 'SELECT * FROM operaciones WHERE id_operacion = $1', [id])) ??
        (await consultarUno(ejecutor, SQL_RESPALDO, [id]));
      return fila ? aEntidad(fila) : null;
    },

    async registrar(datos) {
      const op = normalizarOperacionSincronizada(datos);
      const fila = await consultarUno(
        ejecutor,
        `INSERT INTO operaciones (id_operacion, tipo, usuario_id, recibida_en, resultado, detalle)
         VALUES ($1, $2, $3, COALESCE($4, now()), $5, $6) RETURNING *`,
        [op.idOperacion, op.tipo, op.usuarioId, op.recibidaEn, op.resultado, op.detalle === null ? null : JSON.stringify(op.detalle)],
        { restricciones: { operaciones_pkey: () => new ErrorConflicto('La operación ya se registró.') } },
      );
      return aEntidad(fila);
    },

    /**
     * Borra los registros de idempotencia con más de `dias` días (no es parte del puerto).
     * @param {number} [dias]
     * @param {Date} [ahora] referencia (pruebas); por omisión la hora de la base
     * @returns {Promise<number>} cuántos borró
     */
    async limpiarAntiguas(dias = DIAS_CONSERVACION, ahora = null) {
      const n = Number(dias);
      if (!Number.isInteger(n) || n < 1) throw new RangeError('limpiarAntiguas: los días deben ser un entero ≥ 1.');
      return ejecutarConteo(
        ejecutor,
        `DELETE FROM operaciones WHERE recibida_en < COALESCE($2::timestamptz, now()) - make_interval(days => $1)`,
        [n, ahora],
      );
    },
  };
}
