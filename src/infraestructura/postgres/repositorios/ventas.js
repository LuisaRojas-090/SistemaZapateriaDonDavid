// RepositorioVentas en PostgreSQL (dueño: backend/06). Puerto: src/aplicacion/puertos/repositorio-ventas.js.
// Contrato: pruebas/contratos/suites/ventas-anticipos.js. Estrategia: docs/contratos/postgres.md §14.3.
//
// - `crear`: la venta y TODAS sus partidas en una sola sentencia (CTE `INSERT … RETURNING` + INSERT de las
//   partidas con `unnest … WITH ORDINALITY`, que da el renglón 1..n). O quedan las dos o ninguna, aun
//   fuera de una unidad de trabajo. Folio repetido → `ventas_pkey` → "El folio V-x ya existe.";
//   idOperacion repetido → `ventas_id_operacion_key` → "La operación ya se registró." (errores.js).
// - Lecturas: la venta con sus partidas en UNA consulta (`json_agg … ORDER BY renglon`), sin N+1.
// - `listar`: más reciente primero (fecha, luego folio), `desde` inclusivo y `hasta` exclusivo, índice
//   `ventas_fecha_idx` / `ventas_sucursal_id_fecha_idx`.
// - Dinero en centavos (`aCentavos`/`aPesos`). `id_operacion` es `uuid`: se compara sin distinguir
//   mayúsculas y se devuelve en minúsculas.
import { ORIGENES_VENTA, normalizarVenta } from '../../../dominio/entidades/venta.js';
import { aCentavos, aFecha, aPesos, consultar, consultarUno, listaOpcional } from './_comun.js';
import { idEntero } from './sucursales.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** SELECT de la venta con sus partidas (agrupado por folio). `donde` y `orden` son constantes de este archivo. */
const consultaVentas = (donde, orden = '') => `
  SELECT v.folio, v.sucursal_id, v.usuario_id, v.forma_pago, v.origen, v.apartado_folio, v.total_centavos,
         v.fecha, v.id_operacion,
         coalesce(json_agg(json_build_object(
                    'sku', p.sku, 'nombre', p.nombre, 'talla', p.talla, 'pares', p.pares,
                    'pu', p.precio_unitario_centavos, 'st', p.subtotal_centavos) ORDER BY p.renglon)
                  FILTER (WHERE p.folio IS NOT NULL), '[]'::json) AS partidas
    FROM ventas v
    LEFT JOIN partidas_venta p ON p.folio = v.folio
   WHERE ${donde}
   GROUP BY v.folio
   ${orden}`;

/** Folios de distinta longitud (V-999999 → V-1000000) se ordenan por número, como el simulado. */
const MAS_RECIENTE_PRIMERO = 'ORDER BY v.fecha DESC, length(v.folio) DESC, v.folio DESC';

function aEntidad(fila) {
  return normalizarVenta({
    folio: fila.folio,
    sucursalId: fila.sucursal_id,
    usuarioId: fila.usuario_id,
    formaPago: fila.forma_pago,
    origen: fila.origen,
    apartadoFolio: fila.apartado_folio,
    total: aPesos(fila.total_centavos),
    fecha: fila.fecha,
    idOperacion: fila.id_operacion,
    partidas: fila.partidas.map((p) => ({
      sku: p.sku,
      nombre: p.nombre,
      talla: p.talla,
      pares: p.pares,
      precioUnitario: aPesos(p.pu),
      subtotal: aPesos(p.st),
    })),
  });
}

/**
 * @param {import('pg').Pool|import('pg').PoolClient} ejecutor
 * @returns {import('../../../aplicacion/puertos/repositorio-ventas.js').RepositorioVentas}
 */
export function crearRepositorioVentas(ejecutor) {
  return {
    async crear(datos) {
      const venta = normalizarVenta(datos);
      const p = venta.partidas;
      const fecha = aFecha(venta.fecha) ?? new Date(); // la pone el caso de uso; la hora actual solo si falta
      await consultar(
        ejecutor,
        `WITH v AS (
           INSERT INTO ventas (folio, sucursal_id, usuario_id, forma_pago, origen, apartado_folio, total_centavos, fecha, id_operacion)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
           RETURNING folio)
         INSERT INTO partidas_venta (folio, renglon, sku, nombre, talla, pares, precio_unitario_centavos, subtotal_centavos)
         SELECT v.folio, x.renglon, x.sku, x.nombre, x.talla, x.pares, x.pu, x.st
           FROM v, unnest($10::text[], $11::text[], $12::int[], $13::int[], $14::int[], $15::int[])
                   WITH ORDINALITY AS x(sku, nombre, talla, pares, pu, st, renglon)`,
        [
          venta.folio,
          venta.sucursalId,
          venta.usuarioId,
          venta.formaPago,
          venta.origen,
          venta.apartadoFolio,
          aCentavos(venta.total),
          fecha,
          venta.idOperacion,
          p.map((x) => x.sku),
          p.map((x) => x.nombre),
          p.map((x) => x.talla),
          p.map((x) => x.pares),
          p.map((x) => aCentavos(x.precioUnitario)),
          p.map((x) => aCentavos(x.subtotal)),
        ],
      );
      // Lo guardado es exactamente lo normalizado; el uuid vuelve en minúsculas, como al leerlo.
      return normalizarVenta({ ...venta, fecha, idOperacion: venta.idOperacion?.toLowerCase() ?? null });
    },

    async obtener(folio) {
      const fila = await consultarUno(ejecutor, consultaVentas('v.folio = $1'), [String(folio ?? '')]);
      return fila ? aEntidad(fila) : null;
    },

    async buscarPorIdOperacion(idOperacion) {
      // Un texto que no es UUID no puede estar guardado (y como parámetro uuid daría 22P02).
      if (typeof idOperacion !== 'string' || !UUID.test(idOperacion)) return null;
      const fila = await consultarUno(ejecutor, consultaVentas('v.id_operacion = $1'), [idOperacion]);
      return fila ? aEntidad(fila) : null;
    },

    async listar({ desde, hasta, sucursalIds, origen } = {}) {
      let sucursales = null; // null = todas
      if (Array.isArray(sucursalIds)) {
        sucursales = sucursalIds.map(idEntero).filter((x) => x !== null);
        if (!sucursales.length) return [];
      }
      if (origen && !ORIGENES_VENTA.includes(origen)) return [];
      const filas = await consultar(
        ejecutor,
        consultaVentas(
          `($1::timestamptz IS NULL OR v.fecha >= $1)
       AND ($2::timestamptz IS NULL OR v.fecha < $2)
       AND ($3::int[] IS NULL OR v.sucursal_id = ANY($3))
       AND ($4::origen_venta IS NULL OR v.origen = $4)`,
          MAS_RECIENTE_PRIMERO,
        ),
        [aFecha(desde), aFecha(hasta), listaOpcional(sucursales), origen || null],
      );
      return filas.map(aEntidad);
    },
  };
}
