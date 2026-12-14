// RepositorioApartados en PostgreSQL (dueño: backend/06). Puerto: src/aplicacion/puertos/repositorio-apartados.js.
// Contrato: pruebas/contratos/suites/apartados-traspasos.js. Estrategia: docs/contratos/postgres.md §14.3.
//
// Tablas: `apartados` (una fila) + `historial_apartado` (renglones 1..n). Las lecturas traen el historial
// en la misma consulta (subconsulta con `json_agg … ORDER BY renglon`), sin N+1.
//
// BLOQUEOS (solo dentro de una unidad de trabajo, `paraActualizar` = ' FOR UPDATE'):
// - `obtener` bloquea la fila del apartado ANTES de leerla, en DOS sentencias: primero
//   `SELECT folio … FOR UPDATE` y después la lectura completa. Si fuera una sola sentencia, una acción que
//   esperó el bloqueo recibiría la fila nueva de `apartados` pero el historial con la foto de ANTES de esperar
//   (READ COMMITTED reevalúa solo la fila bloqueada, no las subconsultas): al escribir su historial borraría
//   la entrada de la acción que terminó primero. Con la lectura en una sentencia nueva se ve lo confirmado.
// - `listar` dentro de una unidad bloquea las filas que devuelve, en orden de folio (orden fijo: nunca
//   se cruzan dos revisiones de vencimientos), y las vuelve a leer después del bloqueo. Al esperar, PostgreSQL
//   reevalúa el filtro con la fila confirmada: un apartado que otra transacción ya venció o canceló deja de
//   ser "vivo" y no se procesa dos veces (vencerPendientes devuelve los pares una sola vez).
// - `listar({ clienteId })` dentro de una unidad toma además `pg_advisory_xact_lock(AP, clienteId)`: serializa
//   las solicitudes del MISMO cliente, así dos envíos simultáneos de la misma solicitud no crean dos folios
//   (6.8: el segundo ve el apartado del primero y responde "Ya tenías esta solicitud"). Se libera solo al
//   terminar la transacción.
// - `actualizar` es UNA sentencia: UPDATE de las columnas presentes + reemplazo del historial (upsert de los
//   renglones 1..n y borrado de los > n). Atómica aun fuera de una unidad.
// - `crear` inserta el apartado y su historial en una sentencia; un folio repetido da siempre
//   "El folio AP-x ya existe." (se comprueba antes que los CHECK; si dos llegan a la vez, `apartados_pkey`).
import { ESTADOS_APARTADO, normalizarApartado } from '../../../dominio/entidades/apartado.js';
import { ErrorConflicto, ErrorNoEncontrado } from '../../../dominio/errores.js';
import { aCentavos, aFecha, aPesos, consultar, consultarUno } from './_comun.js';
import { idEntero } from './sucursales.js';

/** Espacio de los bloqueos consultivos de solicitudes por cliente (pg_advisory_xact_lock(int, int)). */
export const ESPACIO_BLOQUEO_CLIENTE = 0x4150; // 'AP'

const COLUMNAS = `a.folio, a.cliente_id, a.sku, a.nombre, a.talla, a.pares, a.sucursal_id, a.total_centavos,
  a.anticipo_sugerido_centavos, a.anticipo_pagado_centavos, a.estado, a.fecha_solicitud, a.fecha_limite,
  a.extendido, a.pares_separados, a.cuenta_incumplimiento, a.venta_folio`;

const HISTORIAL = `(SELECT coalesce(json_agg(json_build_object('fecha', h.fecha, 'usuario', h.usuario, 'accion', h.accion)
                                    ORDER BY h.renglon), '[]'::json)
     FROM historial_apartado h WHERE h.folio = a.folio)`;

/** Más reciente primero (fecha de solicitud, luego folio por número), como el simulado. */
const MAS_RECIENTE_PRIMERO = 'ORDER BY a.fecha_solicitud DESC, length(a.folio) DESC, a.folio DESC';

/** Propiedad de la entidad → columna y conversión al valor de la base (solo columnas que se pueden cambiar). */
const CAMPOS = Object.freeze({
  clienteId: ['cliente_id', (v) => v],
  sku: ['sku', (v) => v],
  nombre: ['nombre', (v) => v],
  talla: ['talla', (v) => v],
  pares: ['pares', (v) => v],
  sucursalId: ['sucursal_id', (v) => v],
  total: ['total_centavos', aCentavos],
  anticipoSugerido: ['anticipo_sugerido_centavos', aCentavos],
  anticipoPagado: ['anticipo_pagado_centavos', aCentavos],
  estado: ['estado', (v) => v],
  fechaSolicitud: ['fecha_solicitud', aFecha],
  fechaLimite: ['fecha_limite', aFecha],
  extendido: ['extendido', (v) => v],
  paresSeparados: ['pares_separados', (v) => v],
  cuentaIncumplimiento: ['cuenta_incumplimiento', (v) => v],
  ventaFolio: ['venta_folio', (v) => v],
});

const aEntidad = (f, historial = f.historial) =>
  normalizarApartado({
    folio: f.folio,
    clienteId: f.cliente_id,
    sku: f.sku,
    nombre: f.nombre,
    talla: f.talla,
    pares: f.pares,
    sucursalId: f.sucursal_id,
    total: aPesos(f.total_centavos),
    anticipoSugerido: aPesos(f.anticipo_sugerido_centavos),
    anticipoPagado: aPesos(f.anticipo_pagado_centavos),
    estado: f.estado,
    fechaSolicitud: f.fecha_solicitud,
    fechaLimite: f.fecha_limite,
    extendido: f.extendido,
    paresSeparados: f.pares_separados,
    cuentaIncumplimiento: f.cuenta_incumplimiento,
    ventaFolio: f.venta_folio,
    historial,
  });

/** Arreglos paralelos del historial para `unnest`. */
const columnasHistorial = (historial) => [historial.map((h) => aFecha(h.fecha)), historial.map((h) => h.usuario), historial.map((h) => h.accion)];

/**
 * @param {import('pg').Pool|import('pg').PoolClient} ejecutor
 * @param {import('./_comun.js').ContextoRepositorio} contexto
 * @returns {import('../../../aplicacion/puertos/repositorio-apartados.js').RepositorioApartados}
 */
export function crearRepositorioApartados(ejecutor, { paraActualizar = '' } = {}) {
  const leer = async (donde, valores, orden = '') =>
    consultar(ejecutor, `SELECT ${COLUMNAS}, ${HISTORIAL} AS historial FROM apartados a WHERE ${donde} ${orden}`, valores);

  return {
    async crear(datos) {
      const ap = normalizarApartado(datos);
      const filas = await consultar(
        ejecutor,
        `WITH nuevo AS (
           INSERT INTO apartados (folio, cliente_id, sku, nombre, talla, pares, sucursal_id, total_centavos,
                                  anticipo_sugerido_centavos, anticipo_pagado_centavos, estado, fecha_solicitud,
                                  fecha_limite, extendido, pares_separados, cuenta_incumplimiento, venta_folio)
           SELECT $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17
            WHERE NOT EXISTS (SELECT 1 FROM apartados WHERE folio = $1)
           RETURNING folio),
         historial AS (
           INSERT INTO historial_apartado (folio, renglon, fecha, usuario, accion)
           SELECT nuevo.folio, x.renglon, x.fecha, x.usuario, x.accion
             FROM nuevo, unnest($18::timestamptz[], $19::text[], $20::text[]) WITH ORDINALITY AS x(fecha, usuario, accion, renglon))
         SELECT folio FROM nuevo`,
        [
          ap.folio,
          ap.clienteId,
          ap.sku,
          ap.nombre,
          ap.talla,
          ap.pares,
          ap.sucursalId,
          aCentavos(ap.total),
          aCentavos(ap.anticipoSugerido),
          aCentavos(ap.anticipoPagado),
          ap.estado,
          aFecha(ap.fechaSolicitud),
          aFecha(ap.fechaLimite),
          ap.extendido,
          ap.paresSeparados,
          ap.cuentaIncumplimiento,
          ap.ventaFolio,
          ...columnasHistorial(ap.historial),
        ],
      );
      if (!filas.length) throw new ErrorConflicto(`El folio ${ap.folio} ya existe.`);
      return ap;
    },

    async obtener(folio) {
      const clave = String(folio ?? '');
      if (paraActualizar) {
        // 1) bloquear; 2) leer en una sentencia nueva (ve lo que confirmó quien tenía el bloqueo).
        const bloqueada = await consultarUno(ejecutor, `SELECT folio FROM apartados WHERE folio = $1${paraActualizar}`, [clave]);
        if (!bloqueada) return null;
      }
      const [fila] = await leer('a.folio = $1', [clave]);
      return fila ? aEntidad(fila) : null;
    },

    async actualizar(folio, cambios = {}) {
      const clave = String(folio ?? '');
      const normalizado = normalizarApartado(cambios); // misma normalización que el simulado, campo por campo
      const sets = [];
      const valores = [clave];
      for (const [propiedad, [columna, convertir]] of Object.entries(CAMPOS)) {
        if (cambios[propiedad] === undefined) continue;
        valores.push(convertir(normalizado[propiedad]));
        sets.push(`${columna} = $${valores.length}`);
      }
      const reemplazaHistorial = Array.isArray(cambios.historial);
      const historial = reemplazaHistorial ? normalizado.historial : [];
      const i = valores.length;
      valores.push(reemplazaHistorial, historial.length, ...columnasHistorial(historial));
      const filas = await consultar(
        ejecutor,
        `WITH a AS (
           UPDATE apartados SET ${sets.length ? sets.join(', ') : 'folio = folio'}
            WHERE folio = $1
           RETURNING *),
         borrados AS (
           DELETE FROM historial_apartado h USING a
            WHERE $${i + 1}::boolean AND h.folio = a.folio AND h.renglon > $${i + 2}),
         puestos AS (
           INSERT INTO historial_apartado (folio, renglon, fecha, usuario, accion)
           SELECT a.folio, x.renglon, x.fecha, x.usuario, x.accion
             FROM a, unnest($${i + 3}::timestamptz[], $${i + 4}::text[], $${i + 5}::text[])
                     WITH ORDINALITY AS x(fecha, usuario, accion, renglon)
            WHERE $${i + 1}::boolean
           ON CONFLICT (folio, renglon) DO UPDATE
              SET fecha = EXCLUDED.fecha, usuario = EXCLUDED.usuario, accion = EXCLUDED.accion)
         SELECT ${COLUMNAS}, CASE WHEN $${i + 1}::boolean THEN NULL ELSE ${HISTORIAL} END AS historial FROM a`,
        valores,
      );
      if (!filas.length) throw new ErrorNoEncontrado('M-GEN-09');
      // La subconsulta final no ve lo que escribió la misma sentencia: si se reemplazó, es el que llegó.
      return aEntidad(filas[0], reemplazaHistorial ? historial : filas[0].historial);
    },

    async listar({ clienteId, sucursalIds, estados } = {}) {
      // Filtros imposibles → [] sin consultar (un estado o id raro daría 22P02).
      const cliente = clienteId === undefined ? null : idEntero(clienteId);
      if (clienteId !== undefined && cliente === null) return [];
      let sucursales = null; // null = todas
      if (Array.isArray(sucursalIds)) {
        sucursales = sucursalIds.map(idEntero).filter((x) => x !== null);
        if (!sucursales.length) return [];
      }
      let conEstado = null;
      if (Array.isArray(estados)) {
        conEstado = estados.filter((e) => ESTADOS_APARTADO.includes(e));
        if (!conEstado.length) return [];
      }
      const donde = `($1::int IS NULL OR a.cliente_id = $1)
        AND ($2::int[] IS NULL OR a.sucursal_id = ANY($2))
        AND ($3::estado_apartado[] IS NULL OR a.estado = ANY($3))`;
      const valores = [cliente, sucursales, conEstado];

      if (!paraActualizar) return (await leer(donde, valores, MAS_RECIENTE_PRIMERO)).map((f) => aEntidad(f));

      // Dentro de una unidad: (cliente) bloqueo consultivo → bloqueo de filas en orden de folio → lectura.
      if (cliente !== null) await consultar(ejecutor, 'SELECT pg_advisory_xact_lock($1::int, $2::int)', [ESPACIO_BLOQUEO_CLIENTE, cliente]);
      const bloqueadas = await consultar(ejecutor, `SELECT a.folio FROM apartados a WHERE ${donde} ORDER BY a.folio${paraActualizar}`, valores);
      if (!bloqueadas.length) return [];
      const filas = await leer('a.folio = ANY($1)', [bloqueadas.map((f) => f.folio)], MAS_RECIENTE_PRIMERO);
      return filas.map((f) => aEntidad(f));
    },
  };
}
