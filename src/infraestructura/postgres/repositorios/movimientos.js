// RepositorioMovimientos en PostgreSQL (dueño: backend/06). Puerto: src/aplicacion/puertos/repositorio-movimientos.js.
// Contrato: pruebas/contratos/suites/movimientos.js y `forma`. Estrategia: docs/contratos/postgres.md §14.3.
//
// Bitácora de SOLO INSERCIÓN (6.21): este repositorio no tiene actualizar ni eliminar, y además la base
// rechaza cualquier UPDATE o DELETE con el trigger `movimientos_solo_insercion_trg` (migración 0005).
//
// - `registrar`: un INSERT … RETURNING. El id (bigserial) es creciente. Dentro de una unidad de trabajo se
//   revierte con ella (ninguna operación fallida deja movimiento).
// - `listar`: más reciente primero por (fecha DESC, id DESC), el índice `movimientos_fecha_id_idx`.
//   El total y la página salen de UNA consulta (mismo instante de lectura): el conteo es una subconsulta
//   y la página un LATERAL con LIMIT/OFFSET. Así `total` y `elementos` nunca se contradicen.
//   Paginación por `limite`/`desplazamiento` (lo que define el puerto y usa K6, 50 por página).
// - `listarAutores`: un renglón por autor (DISTINCT ON) con el usuario y nombre de su primer movimiento,
//   como el simulado; el orden por nombre se hace en JS con `localeCompare('es-MX')` (pocas filas).
import { TIPOS_MOVIMIENTO, normalizarMovimiento } from '../../../dominio/entidades/movimiento.js';
import { aFecha, consultar, consultarUno, filaACamel } from './_comun.js';
import { idEntero } from './sucursales.js';

const COLUMNAS = `id, fecha, tipo, usuario_id, usuario, nombre, rol, sucursal_base, sucursal_id, destino_id,
  recibe, sku, nombre_producto, talla, pares, motivo`;
const aEntidad = (fila) => normalizarMovimiento(filaACamel(fila));
const vacio = (v) => v === undefined || v === null || v === '';

/**
 * @param {import('pg').Pool|import('pg').PoolClient} ejecutor
 * @returns {import('../../../aplicacion/puertos/repositorio-movimientos.js').RepositorioMovimientos}
 */
export function crearRepositorioMovimientos(ejecutor) {
  return {
    async registrar(datos) {
      const m = normalizarMovimiento(datos);
      const fila = await consultarUno(
        ejecutor,
        `INSERT INTO movimientos (fecha, tipo, usuario_id, usuario, nombre, rol, sucursal_base, sucursal_id, destino_id,
                                  recibe, sku, nombre_producto, talla, pares, motivo)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
         RETURNING ${COLUMNAS}`,
        [
          // La fecha la pone el caso de uso (reloj inyectable); la hora actual solo si no llegó ninguna.
          aFecha(m.fecha) ?? new Date(),
          m.tipo,
          m.usuarioId,
          m.usuario,
          m.nombre,
          m.rol,
          m.sucursalBase,
          m.sucursalId,
          m.destinoId,
          m.recibe,
          m.sku,
          m.nombreProducto,
          m.talla,
          m.pares,
          m.motivo,
        ],
      );
      return aEntidad(fila);
    },

    async listar({ sucursalId, usuarioId, tipo, desde, hasta, limite, desplazamiento = 0 } = {}) {
      // Filtros que no pueden coincidir con nada (el simulado devuelve lista vacía): no se mandan a la base,
      // así un id o tipo raro no llega como 22P02.
      const sucursal = vacio(sucursalId) ? null : idEntero(sucursalId);
      const usuario = vacio(usuarioId) ? null : idEntero(usuarioId);
      if ((!vacio(sucursalId) && sucursal === null) || (!vacio(usuarioId) && usuario === null)) return { elementos: [], total: 0 };
      if (tipo && !TIPOS_MOVIMIENTO.includes(tipo)) return { elementos: [], total: 0 };

      const tope = Number.isInteger(limite) && limite > 0 ? limite : null; // null = sin límite (LIMIT ALL)
      const inicio = Math.max(Number(desplazamiento) || 0, 0);
      const donde = `($1::int IS NULL OR sucursal_id = $1 OR destino_id = $1)
           AND ($2::int IS NULL OR usuario_id = $2)
           AND ($3::tipo_movimiento IS NULL OR tipo = $3)
           AND ($4::timestamptz IS NULL OR fecha >= $4)
           AND ($5::timestamptz IS NULL OR fecha < $5)`;
      const filas = await consultar(
        ejecutor,
        `SELECT t.total, m.*
           FROM (SELECT count(*) AS total FROM movimientos WHERE ${donde}) t
           LEFT JOIN LATERAL (
                 SELECT ${COLUMNAS} FROM movimientos WHERE ${donde}
                  ORDER BY fecha DESC, id DESC
                  LIMIT $6 OFFSET $7) m ON true`,
        [sucursal, usuario, tipo || null, aFecha(desde), aFecha(hasta), tope, inicio],
      );
      const total = filas[0]?.total ?? 0;
      const elementos = filas.filter((f) => f.id !== null).map(({ total: _t, ...fila }) => aEntidad(fila));
      return { elementos, total };
    },

    async listarAutores() {
      const filas = await consultar(
        ejecutor,
        `SELECT DISTINCT ON (usuario_id) usuario_id AS id, usuario, nombre
           FROM movimientos
          ORDER BY usuario_id, id`,
      );
      return filas
        .map((f) => ({ id: f.id, usuario: f.usuario, nombre: f.nombre }))
        .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es-MX'));
    },
  };
}
