// RepositorioExistencias en PostgreSQL (dueño: backend/05). Puerto: src/aplicacion/puertos/repositorio-existencias.js.
// Contrato: pruebas/contratos/suites/existencias.js. Consultas principales: docs/contratos/postgres.md §14.2.
//
// - `descontar` es atómico SIN lectura previa: `UPDATE … SET pares = pares - $4 WHERE … AND pares >= $4`.
//   Dos descuentos simultáneos del último par: el segundo espera el bloqueo de fila, reevalúa la
//   condición con el valor ya confirmado y no actualiza nada → ErrorConflicto con `datos.disponibles`.
//   Nunca hay negativos (además, `existencias_pares_check`).
// - `sumar` y `fijar`: `INSERT … ON CONFLICT (sku, sucursal_id, talla) DO UPDATE` (crea la fila si no existe).
//   `fijar(…, 0)` conserva la fila: la talla sigue siendo del modelo.
// - `listar({ sku })` dentro de una unidad de trabajo bloquea las filas del modelo (`FOR UPDATE`, en el orden
//   fijo sku → sucursal → talla de postgres.md §7): el caso de uso de edición lee y luego reemplaza.
//   Sin `sku`, o fuera de una unidad, lee sin bloquear.
// - Orden: sku, sucursalId, talla, el mismo que el simulado, resuelto en SQL (ver ORDEN).
import { normalizarExistencia } from '../../../dominio/entidades/existencia.js';
import { normalizarSku } from '../../../dominio/entidades/producto.js';
import { ErrorConflicto, ErrorValidacion } from '../../../dominio/errores.js';
import { consultar, consultarUno, filaACamel } from './_comun.js';
import { idEntero } from './sucursales.js';

const COLUMNAS = 'sku, sucursal_id, talla, pares';
const aEntidad = (fila) => normalizarExistencia(filaACamel(fila));
const enteroDesde = (n, minimo) => Number.isInteger(n) && n >= minimo;
const parValido = (pares, minimo) => {
  if (!enteroDesde(pares, minimo)) throw new ErrorValidacion({ pares: 'Escribe un número válido.' });
};
/** Talla entera o null (una talla que no es entero no existe). */
const tallaEntera = (talla) => (Number.isInteger(Number(talla)) && String(talla).trim() !== '' ? Number(talla) : null);

/**
 * Mismo orden que el simulado (sku con `localeCompare`, sucursal numérica, talla) resuelto en SQL.
 * `COLLATE "C"` (por bytes) da el mismo orden que `localeCompare` para los SKU, cuyo alfabeto está fijado por
 * `productos_sku_check` (`^[A-Z0-9-]{3,20}$`): en los dos, '-' < dígitos < mayúsculas y el prefijo va primero.
 * No depende de la intercalación de la base y evita ordenar ~54 000 filas en JS (≈ 340 ms con Intl.Collator).
 * Lo comprueba crud.test.js contra el comparador del simulado.
 */
const ORDEN = 'sku COLLATE "C", sucursal_id, talla';

/**
 * @param {import('pg').Pool|import('pg').PoolClient} ejecutor
 * @param {import('./_comun.js').ContextoRepositorio} contexto
 * @returns {import('../../../aplicacion/puertos/repositorio-existencias.js').RepositorioExistencias}
 */
export function crearRepositorioExistencias(ejecutor, { paraActualizar = '' } = {}) {
  /** Valida la clave; null si no puede existir (sucursal o talla no enteras). */
  const clave = (sku, sucursalId, talla) => {
    const s = idEntero(sucursalId);
    const t = tallaEntera(talla);
    return s === null || t === null ? null : [normalizarSku(sku), s, t];
  };

  const escribir = async (sql, sku, sucursalId, talla, pares) => {
    const k = clave(sku, sucursalId, talla);
    // Una sucursal o talla imposible no puede guardarse: mismo error que una referencia inexistente.
    if (!k) throw new ErrorValidacion({ talla: 'Escribe un número válido.' });
    return aEntidad(await consultarUno(ejecutor, sql, [...k, pares]));
  };

  return {
    async listar({ sku, skus, sucursalId, sucursalIds, conPares } = {}) {
      // Los filtros con ids que no son enteros no pueden coincidir con nada (el simulado devuelve []).
      const unaSucursal = sucursalId === undefined ? null : idEntero(sucursalId);
      if (sucursalId !== undefined && unaSucursal === null) return [];
      let variasSucursales = null;
      if (Array.isArray(sucursalIds)) {
        variasSucursales = sucursalIds.map(idEntero).filter((x) => x !== null);
        if (!variasSucursales.length) return [];
      }
      const unSku = sku === undefined ? null : normalizarSku(sku);
      const variosSkus = Array.isArray(skus) ? skus.map(normalizarSku) : null;
      if (variosSkus && !variosSkus.length) return [];
      const valores = [unSku, variosSkus, unaSucursal, variasSucursales, conPares === true];
      const donde = `WHERE ($1::text   IS NULL OR sku = $1)
            AND ($2::text[] IS NULL OR sku = ANY($2))
            AND ($3::int    IS NULL OR sucursal_id = $3)
            AND ($4::int[]  IS NULL OR sucursal_id = ANY($4))
            AND ($5::boolean IS NOT TRUE OR pares > 0)`;
      // Bloqueo solo dentro de una unidad de trabajo y solo para un modelo (lectura antes de reemplazar).
      if (unSku !== null && paraActualizar) {
        const filas = await consultar(ejecutor, `SELECT ${COLUMNAS} FROM existencias ${donde} ORDER BY ${ORDEN}${paraActualizar}`, valores);
        return filas.map(aEntidad);
      }
      // Sin bloqueo: una fila por (sku, sucursal) con sus tallas y pares en arreglos. Con 2 000 modelos y 3
      // sucursales son ~6 000 filas en vez de ~54 000: la mitad del tiempo de transferencia y conversión.
      const grupos = await consultar(
        ejecutor,
        `SELECT sku, sucursal_id, array_agg(talla ORDER BY talla) AS tallas, array_agg(pares ORDER BY talla) AS pares
           FROM existencias ${donde}
          GROUP BY sku, sucursal_id
          ORDER BY sku COLLATE "C", sucursal_id`,
        valores,
      );
      const lista = [];
      for (const g of grupos) {
        for (let i = 0; i < g.tallas.length; i += 1) {
          lista.push(normalizarExistencia({ sku: g.sku, sucursalId: g.sucursal_id, talla: g.tallas[i], pares: g.pares[i] }));
        }
      }
      return lista;
    },

    async obtener(sku, sucursalId, talla) {
      const k = clave(sku, sucursalId, talla);
      if (!k) return null;
      const fila = await consultarUno(
        ejecutor,
        `SELECT ${COLUMNAS} FROM existencias WHERE sku = $1 AND sucursal_id = $2 AND talla = $3${paraActualizar}`,
        k,
      );
      return fila ? aEntidad(fila) : null;
    },

    async fijar(sku, sucursalId, talla, pares) {
      parValido(pares, 0);
      return escribir(
        `INSERT INTO existencias (sku, sucursal_id, talla, pares) VALUES ($1, $2, $3, $4)
         ON CONFLICT (sku, sucursal_id, talla) DO UPDATE SET pares = EXCLUDED.pares
         RETURNING ${COLUMNAS}`,
        sku, sucursalId, talla, pares,
      );
    },

    async sumar(sku, sucursalId, talla, pares) {
      parValido(pares, 1);
      return escribir(
        `INSERT INTO existencias (sku, sucursal_id, talla, pares) VALUES ($1, $2, $3, $4)
         ON CONFLICT (sku, sucursal_id, talla) DO UPDATE SET pares = existencias.pares + EXCLUDED.pares
         RETURNING ${COLUMNAS}`,
        sku, sucursalId, talla, pares,
      );
    },

    async descontar(sku, sucursalId, talla, pares) {
      parValido(pares, 1);
      const k = clave(sku, sucursalId, talla);
      const sinExistencia = (disponibles) =>
        new ErrorConflicto('No hay existencia suficiente.', {
          sku: normalizarSku(sku),
          sucursalId,
          talla: Number(talla),
          disponibles,
        });
      if (!k) throw sinExistencia(0);
      const fila = await consultarUno(
        ejecutor,
        `UPDATE existencias SET pares = pares - $4
          WHERE sku = $1 AND sucursal_id = $2 AND talla = $3 AND pares >= $4
          RETURNING ${COLUMNAS}`,
        [...k, pares],
      );
      if (fila) return aEntidad(fila);
      // No alcanzó (o no hay fila = 0 pares). Se lee solo para informar cuántos hay; no se cambió nada.
      const actual = await consultarUno(ejecutor, 'SELECT pares FROM existencias WHERE sku = $1 AND sucursal_id = $2 AND talla = $3', k);
      throw sinExistencia(actual?.pares ?? 0);
    },
  };
}
