// RepositorioInformes en PostgreSQL (dueño: backend/07). Puerto: src/aplicacion/puertos/repositorio-informes.js.
// Contrato: pruebas/contratos/suites/informes.js. Definición de cada indicador: docs/reportes/frontend-12-dashboard.md §5.
// Documentación y planes de ejecución: docs/contratos/postgres.md §14.4.
//
// Debe devolver EXACTAMENTE lo mismo que el simulado (dominio/reglas-negocio/informes.js) para los mismos datos;
// lo comprueba pruebas/postgres/informes-equivalencia.test.js con 300 operaciones aleatorias.
//
// - Periodos: el caso de uso calcula `desde`/`hasta` con `rangoPeriodo` del dominio (medianoche de
//   America/Mexico_City, DB-07). Aquí solo se filtra `fecha >= desde AND fecha < hasta` sobre `timestamptz`, que
//   usa `ventas_fecha_idx` / `ventas_sucursal_id_fecha_idx` (y los de anticipos). No se convierte la columna con
//   `AT TIME ZONE` en el WHERE: eso impediría usar el índice y daría el mismo rango.
// - Sucursales: `sucursalIds` nulo = todas; lista = solo esas; lista vacía (o sin ids válidos) = ninguna.
// - Dinero: se suman centavos enteros (bigint) y se convierten a pesos al final con `aPesos`.
// - Orden de texto: `COLLATE "C"` da el mismo orden que `localeCompare` del simulado para los SKU
//   (`[A-Z0-9-]`, postgres.md §14.2) y para conceptos y formas de pago (todas empiezan con mayúscula y difieren
//   en letras ASCII antes de cualquier acento).
import { CONFIGURACION } from '../../../dominio/reglas-negocio/configuracion.js';
import { aFecha, aPesos, consultar, consultarUno } from '../repositorios/_comun.js';
import { idEntero } from '../repositorios/sucursales.js';

/**
 * `null`/`undefined` → null (todas); arreglo → enteros válidos (puede quedar vacío = ninguna).
 * @returns {number[]|null}
 */
function sucursalesDe(sucursalIds) {
  if (sucursalIds === null || sucursalIds === undefined) return null;
  const lista = Array.isArray(sucursalIds) ? sucursalIds : [sucursalIds];
  return lista.map(idEntero).filter((x) => x !== null);
}

const ninguna = (sucursales) => Array.isArray(sucursales) && sucursales.length === 0;

/** Parámetros comunes $1 desde, $2 hasta, $3 sucursales. */
const parametros = ({ desde = null, hasta = null } = {}, sucursales) => [aFecha(desde), aFecha(hasta), sucursales];

/** Condición del periodo y sucursal sobre el alias `t` (ventas o anticipos). Constante del archivo, no datos. */
const EN_PERIODO = (t) => `($1::timestamptz IS NULL OR ${t}.fecha >= $1)
     AND ($2::timestamptz IS NULL OR ${t}.fecha < $2)
     AND ($3::int[] IS NULL OR ${t}.sucursal_id = ANY($3))`;

/**
 * Ranking por SKU: pares desc, importe desc, sku asc. Nombre y marca del producto actual (si no existiera:
 * nombre de la partida y marca ''; partidas_venta.sku tiene llave foránea, así que no pasa).
 * `origen` = de dónde salen las partidas (con o sin filtro por la venta).
 */
const consultaRanking = (origen) => `
    WITH agregado AS (
      SELECT p.sku, sum(p.pares)::bigint AS pares, sum(p.subtotal_centavos)::bigint AS importe_centavos,
             min(p.nombre) AS nombre_partida
        ${origen}
       GROUP BY p.sku
    )
    SELECT row_number() OVER (ORDER BY a.pares DESC, a.importe_centavos DESC, a.sku COLLATE "C")::int AS posicion,
           a.sku, coalesce(pr.nombre, a.nombre_partida) AS nombre, coalesce(pr.marca, '') AS marca,
           a.pares, a.importe_centavos
      FROM agregado a
      LEFT JOIN productos pr ON pr.sku = a.sku
     ORDER BY a.pares DESC, a.importe_centavos DESC, a.sku COLLATE "C"
     LIMIT $4`;

export const SQL = Object.freeze({
  // Vendido · Tickets · Pares. Dos agregados independientes: el planificador usa el índice de fecha y el de la
  // llave de partidas para "hoy" (pocas ventas) y joins hash para "todo". (Un LATERAL por venta obligaba a 50 000
  // búsquedas por índice: 1,2 s con 50 000 ventas; así, ≈ 0,1 s.)
  totalesVentas: `
    SELECT t.vendido_centavos, t.tickets,
           (SELECT coalesce(sum(p.pares), 0)::bigint
              FROM ventas v JOIN partidas_venta p ON p.folio = v.folio
             WHERE ${EN_PERIODO('v')}) AS pares
      FROM (SELECT coalesce(sum(v.total_centavos), 0)::bigint AS vendido_centavos, count(*)::int AS tickets
              FROM ventas v
             WHERE ${EN_PERIODO('v')}) t`,

  rankingProductos: consultaRanking(`FROM ventas v
        JOIN partidas_venta p ON p.folio = v.folio
       WHERE ${EN_PERIODO('v')}`),

  // Sin periodo ni sucursal (top 3 del admin, todo el historial, D-06): toda partida pertenece a una venta
  // (llave foránea), así que no hace falta unir con ventas. $1–$3 se declaran para conservar los parámetros.
  rankingProductosSinFiltro: consultaRanking(`FROM partidas_venta p
       WHERE $1::timestamptz IS NULL AND $2::timestamptz IS NULL AND $3::int[] IS NULL`),

  // Corte de caja: ventas y anticipos del periodo, por (sucursal, concepto, forma de pago).
  corteDeCaja: `
    SELECT c.sucursal_id, c.concepto, c.forma_pago::text AS forma_pago,
           count(*)::int AS tickets, sum(c.centavos)::bigint AS total_centavos
      FROM (
        SELECT v.sucursal_id, 'Venta' AS concepto, v.forma_pago, v.total_centavos AS centavos
          FROM ventas v
         WHERE ${EN_PERIODO('v')}
        UNION ALL
        SELECT a.sucursal_id, 'Anticipo' AS concepto, a.forma_pago, a.monto_centavos::bigint AS centavos
          FROM anticipos a
         WHERE ${EN_PERIODO('a')}
      ) c
     GROUP BY c.sucursal_id, c.concepto, c.forma_pago
     ORDER BY c.sucursal_id::text COLLATE "C", c.concepto COLLATE "C", c.forma_pago::text COLLATE "C"`,

  // Productos en apartado: pares de Confirmada y Apartado con fecha límite >= ahora.
  paresEnApartado: `
    SELECT coalesce(sum(a.pares), 0)::bigint AS pares
      FROM apartados a
     WHERE a.estado IN ('Confirmada', 'Apartado')
       AND a.fecha_limite >= $1
       AND ($2::int[] IS NULL OR a.sucursal_id = ANY($2))`,

  // Stock crítico: (sku, sucursal) visibles con 1 <= Σ pares <= máximo. Orden: pares asc, sku, sucursal.
  // Las filas con 0 pares no cambian la suma (y un grupo todo en 0 no entra), así que se descartan antes de
  // agrupar (índice parcial existencias_sucursal_id_idx para el encargado). El producto se une al final, solo
  // con los grupos que quedan.
  stockCritico: `
    SELECT c.sku, c.sucursal_id, c.pares, coalesce(p.nombre, '') AS nombre, coalesce(p.marca, '') AS marca
      FROM (SELECT e.sku, e.sucursal_id, sum(e.pares)::int AS pares
              FROM existencias e
             WHERE e.pares > 0 AND ($1::int[] IS NULL OR e.sucursal_id = ANY($1))
             GROUP BY e.sku, e.sucursal_id
            HAVING sum(e.pares) BETWEEN 1 AND $2) c
      LEFT JOIN productos p ON p.sku = c.sku
     ORDER BY c.pares, c.sku COLLATE "C", c.sucursal_id`,
});

/**
 * @param {import('pg').Pool|import('pg').PoolClient} ejecutor
 * @returns {import('../../../aplicacion/puertos/repositorio-informes.js').RepositorioInformes}
 */
export function crearRepositorioInformes(ejecutor) {
  return {
    async totalesVentas(filtro = {}) {
      const sucursales = sucursalesDe(filtro.sucursalIds);
      if (ninguna(sucursales)) return { vendido: 0, tickets: 0, pares: 0 };
      const f = await consultarUno(ejecutor, SQL.totalesVentas, parametros(filtro, sucursales));
      return { vendido: aPesos(f.vendido_centavos), tickets: f.tickets, pares: Number(f.pares) };
    },

    async rankingProductos({ limite = 10, ...filtro } = {}) {
      const sucursales = sucursalesDe(filtro.sucursalIds);
      const n = Math.max(0, Math.trunc(Number(limite)) || 0);
      if (ninguna(sucursales) || n === 0) return [];
      const valores = [...parametros(filtro, sucursales), n];
      const sinFiltro = valores[0] === null && valores[1] === null && sucursales === null;
      const filas = await consultar(ejecutor, sinFiltro ? SQL.rankingProductosSinFiltro : SQL.rankingProductos, valores);
      return filas.map((f) => ({
        posicion: f.posicion,
        sku: f.sku,
        nombre: f.nombre,
        marca: f.marca,
        pares: Number(f.pares),
        importe: aPesos(f.importe_centavos),
      }));
    },

    async corteDeCaja(filtro = {}) {
      const sucursales = sucursalesDe(filtro.sucursalIds);
      const filas = ninguna(sucursales)
        ? []
        : (await consultar(ejecutor, SQL.corteDeCaja, parametros(filtro, sucursales))).map((f) => ({
            sucursalId: f.sucursal_id,
            concepto: f.concepto,
            formaPago: f.forma_pago,
            tickets: f.tickets,
            total: aPesos(f.total_centavos),
          }));
      // totalGeneral en centavos para no acumular error de redondeo (igual a Σ redondearDinero del simulado).
      const centavos = filas.reduce((s, f) => s + Math.round(f.total * 100), 0);
      return { filas, totalGeneral: aPesos(centavos), ticketsTotales: filas.reduce((s, f) => s + f.tickets, 0) };
    },

    async paresEnApartado({ sucursalIds = null, ahora } = {}) {
      const sucursales = sucursalesDe(sucursalIds);
      if (ninguna(sucursales)) return 0;
      const f = await consultarUno(ejecutor, SQL.paresEnApartado, [aFecha(ahora) ?? new Date(), sucursales]);
      return Number(f.pares);
    },

    async stockCritico({ sucursalIds = null } = {}) {
      const sucursales = sucursalesDe(sucursalIds);
      if (ninguna(sucursales)) return [];
      const filas = await consultar(ejecutor, SQL.stockCritico, [sucursales, CONFIGURACION.stockCriticoMaxPares]);
      return filas.map((f) => ({ sku: f.sku, sucursalId: f.sucursal_id, pares: f.pares, nombre: f.nombre, marca: f.marca }));
    },
  };
}
