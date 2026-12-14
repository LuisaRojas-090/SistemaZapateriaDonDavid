// RepositorioAnticipos en PostgreSQL (dueño: backend/06). Puerto: src/aplicacion/puertos/repositorio-anticipos.js.
// Contrato: pruebas/contratos/suites/ventas-anticipos.js. Estrategia: docs/contratos/postgres.md §14.3.
//
// Ingresos de caja de los apartados (entran en el corte de caja junto con las ventas).
// - `crear`: INSERT … RETURNING; el id (serial) lo asigna la base. Dentro de la unidad de trabajo del
//   anticipo (registrarAnticipo) se revierte junto con la separación de pares y el cambio de estado.
// - `listar`: más reciente primero (fecha, id), filtros por periodo (`hasta` exclusivo), sucursales
//   (`[]` = ninguna, ausente = todas) y folio del apartado. Índices `anticipos_fecha_idx` y
//   `anticipos_sucursal_id_fecha_idx`.
import { normalizarAnticipo } from '../../../dominio/entidades/anticipo.js';
import { aCentavos, aFecha, aPesos, consultar, consultarUno, listaOpcional } from './_comun.js';
import { idEntero } from './sucursales.js';

const COLUMNAS = 'id, apartado_folio, sucursal_id, usuario_id, monto_centavos, forma_pago, fecha';

const aEntidad = (f) =>
  normalizarAnticipo({
    id: f.id,
    apartadoFolio: f.apartado_folio,
    sucursalId: f.sucursal_id,
    usuarioId: f.usuario_id,
    monto: aPesos(f.monto_centavos),
    formaPago: f.forma_pago,
    fecha: f.fecha,
  });

/**
 * @param {import('pg').Pool|import('pg').PoolClient} ejecutor
 * @returns {import('../../../aplicacion/puertos/repositorio-anticipos.js').RepositorioAnticipos}
 */
export function crearRepositorioAnticipos(ejecutor) {
  return {
    async crear(datos) {
      const a = normalizarAnticipo(datos);
      const fila = await consultarUno(
        ejecutor,
        `INSERT INTO anticipos (apartado_folio, sucursal_id, usuario_id, monto_centavos, forma_pago, fecha)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING ${COLUMNAS}`,
        [a.apartadoFolio, a.sucursalId, a.usuarioId, aCentavos(a.monto), a.formaPago, aFecha(a.fecha) ?? new Date()],
      );
      return aEntidad(fila);
    },

    async listar({ desde, hasta, sucursalIds, apartadoFolio } = {}) {
      let sucursales = null; // null = todas
      if (Array.isArray(sucursalIds)) {
        sucursales = sucursalIds.map(idEntero).filter((x) => x !== null);
        if (!sucursales.length) return [];
      }
      const filas = await consultar(
        ejecutor,
        `SELECT ${COLUMNAS} FROM anticipos
          WHERE ($1::timestamptz IS NULL OR fecha >= $1)
            AND ($2::timestamptz IS NULL OR fecha < $2)
            AND ($3::int[] IS NULL OR sucursal_id = ANY($3))
            AND ($4::text IS NULL OR apartado_folio = $4)
          ORDER BY fecha DESC, id DESC`,
        [aFecha(desde), aFecha(hasta), listaOpcional(sucursales), apartadoFolio || null],
      );
      return filas.map(aEntidad);
    },
  };
}
