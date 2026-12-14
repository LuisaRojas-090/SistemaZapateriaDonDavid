// RepositorioClientes en PostgreSQL (dueño: backend/04). Puerto: src/aplicacion/puertos/repositorio-clientes.js.
//
// Tablas: `clientes` (bloqueo, incumplimientos_base) e `incumplimientos` (historial de folios, uno
// por fila; la llave primaria (usuario_id, apartado_folio) hace que cada folio cuente una sola vez).
// Las lecturas traen el historial en la MISMA consulta (array_agg), sin N+1.
import { normalizarCliente } from '../../../dominio/entidades/cliente.js';
import { booleano, id as aId } from '../../../dominio/entidades/_comun.js';
import { ErrorNoEncontrado } from '../../../dominio/errores.js';
import { aFecha, consultar, consultarUno, filaACamel } from './_comun.js';

// El orden del historial es el de registro (como el arreglo del simulado).
const SELECCION = `
  SELECT c.usuario_id, c.bloqueado, c.bloqueado_desde, c.motivo_bloqueo, c.incumplimientos_base,
         coalesce(
           array_agg(i.apartado_folio ORDER BY i.registrado_en, i.apartado_folio) FILTER (WHERE i.apartado_folio IS NOT NULL),
           '{}'
         ) AS incumplimientos
    FROM clientes c
    LEFT JOIN incumplimientos i ON i.usuario_id = c.usuario_id`;

const aEntidad = (fila) => normalizarCliente(filaACamel(fila));

function idEntero(valor) {
  const n = aId(valor);
  return Number.isSafeInteger(n) ? n : null;
}

const presente = (objeto, campo) => objeto[campo] !== undefined;

/** Folios únicos, en orden, como normalizarCliente. */
const folios = (lista) => [...new Set((Array.isArray(lista) ? lista : [lista]).map((f) => String(f ?? '').trim()).filter(Boolean))];

/**
 * @param {import('pg').Pool|import('pg').PoolClient} ejecutor
 * @returns {import('../../../aplicacion/puertos/repositorio-clientes.js').RepositorioClientes}
 */
export function crearRepositorioClientes(ejecutor) {
  const obtener = async (usuarioId) => {
    const n = idEntero(usuarioId);
    if (n === null) return null;
    const fila = await consultarUno(ejecutor, `${SELECCION} WHERE c.usuario_id = $1 GROUP BY c.usuario_id`, [n]);
    return fila ? aEntidad(fila) : null;
  };

  return {
    async listar() {
      const filas = await consultar(ejecutor, `${SELECCION} GROUP BY c.usuario_id ORDER BY c.usuario_id`);
      return filas.map(aEntidad);
    },

    obtener,

    async crear(datos = {}) {
      const c = normalizarCliente(datos);
      const n = idEntero(c.usuarioId);
      if (n === null) throw new ErrorNoEncontrado('M-GEN-09');
      // Una sentencia: el cliente y su historial. Usuario inexistente → 23503 → M-GEN-09;
      // cliente repetido → clientes_pkey → M-AUT-03 (errores.js).
      await consultar(
        ejecutor,
        `WITH nuevo AS (
           INSERT INTO clientes (usuario_id, bloqueado, bloqueado_desde, motivo_bloqueo, incumplimientos_base)
           VALUES ($1, $2, $3, $4, $5)
           RETURNING usuario_id
         )
         INSERT INTO incumplimientos (usuario_id, apartado_folio)
         SELECT nuevo.usuario_id, f.folio
           FROM nuevo, unnest($6::text[]) WITH ORDINALITY AS f(folio, n)
          ORDER BY f.n`,
        [n, c.bloqueado, aFecha(c.bloqueadoDesde), c.motivoBloqueo, c.incumplimientosBase, [...c.incumplimientos]],
      );
      return obtener(n);
    },

    async actualizar(usuarioId, cambios = {}) {
      const n = idEntero(usuarioId);
      if (n === null) throw new ErrorNoEncontrado('M-GEN-09');
      const conHistorial = presente(cambios, 'incumplimientos');
      // Una sentencia: los campos presentes reemplazan a los actuales. `incumplimientos` es el
      // historial completo (como en el simulado): se borran los folios que ya no están y se agregan
      // los nuevos (ON CONFLICT DO NOTHING: registrar un folio dos veces no lo cuenta dos veces).
      // Los folios que se conservan mantienen su fecha de registro y su orden.
      const fila = await consultarUno(
        ejecutor,
        `WITH cambiado AS (
           UPDATE clientes SET
             bloqueado            = coalesce($2::boolean, bloqueado),
             bloqueado_desde      = CASE WHEN $3::boolean THEN $4::timestamptz ELSE bloqueado_desde END,
             motivo_bloqueo       = coalesce($5::text, motivo_bloqueo),
             incumplimientos_base = greatest(coalesce($6::int, incumplimientos_base), 0)
           WHERE usuario_id = $1
           RETURNING usuario_id
         ),
         quitados AS (
           DELETE FROM incumplimientos
            WHERE $7::boolean AND usuario_id IN (SELECT usuario_id FROM cambiado)
              AND NOT (apartado_folio = ANY($8::text[]))
         ),
         agregados AS (
           INSERT INTO incumplimientos (usuario_id, apartado_folio)
           SELECT cambiado.usuario_id, f.folio
             FROM cambiado, unnest($8::text[]) WITH ORDINALITY AS f(folio, n)
            WHERE $7::boolean
            ORDER BY f.n
           ON CONFLICT ON CONSTRAINT incumplimientos_pkey DO NOTHING
         )
         SELECT usuario_id FROM cambiado`,
        [
          n,
          presente(cambios, 'bloqueado') ? booleano(cambios.bloqueado, false) : null,
          presente(cambios, 'bloqueadoDesde'),
          presente(cambios, 'bloqueadoDesde') ? aFecha(cambios.bloqueadoDesde) : null,
          presente(cambios, 'motivoBloqueo') ? String(cambios.motivoBloqueo ?? '').trim() : null,
          presente(cambios, 'incumplimientosBase') ? Math.trunc(Number(cambios.incumplimientosBase) || 0) : null,
          conHistorial,
          conHistorial ? folios(cambios.incumplimientos) : [],
        ],
      );
      if (!fila) throw new ErrorNoEncontrado('M-GEN-09');
      return obtener(n);
    },
  };
}
