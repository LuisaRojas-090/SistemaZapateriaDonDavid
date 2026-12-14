// RepositorioTraspasos en PostgreSQL (dueño: backend/06). Puerto: src/aplicacion/puertos/repositorio-traspasos.js.
// Contrato: pruebas/contratos/suites/apartados-traspasos.js. Estrategia: docs/contratos/postgres.md §14.3.
//
// Una fila por traspaso; cada firma (envío, recepción, cancelación) son 4 columnas (todas NULL = sin firma).
// - `obtener` dentro de una unidad de trabajo toma `FOR UPDATE` (DB-06): recibir/cancelar leen, verifican el
//   estado y actualizan; la segunda recepción simultánea espera y lee el traspaso ya "Recibido" → 409.
//   (Una sola tabla: la fila que devuelve FOR UPDATE tras esperar ya es la confirmada.)
// - `actualizar` hacia un estado final (Recibido / Cancelado) lleva además la condición
//   `AND estado = 'En tránsito'`: si el traspaso ya cambió, no se toca y se responde
//   "Este traspaso ya fue <estado>." (409). Es una segunda defensa: aunque un caso de uso olvidara leer con
//   bloqueo, un traspaso nunca se recibe dos veces ni se recibe y cancela.
// - `crear`: un folio repetido da siempre "El folio T-x ya existe." (se comprueba antes que los CHECK; si dos
//   llegan a la vez, `traspasos_pkey`).
import { ESTADOS_TRASPASO, normalizarFirma, normalizarTraspaso } from '../../../dominio/entidades/traspaso.js';
import { ErrorConflicto, ErrorNoEncontrado } from '../../../dominio/errores.js';
import { aFecha, consultar, consultarUno, listaOpcional } from './_comun.js';
import { idEntero } from './sucursales.js';

const FIRMAS = Object.freeze(['envio', 'recepcion', 'cancelacion']);
const ESTADOS_FINALES = Object.freeze(['Recibido', 'Cancelado']);

const COLUMNAS = `folio, origen_id, destino_id, sku, nombre, talla, pares, nota, para_usuario_id, estado,
  ${FIRMAS.map((f) => `${f}_usuario, ${f}_nombre, ${f}_sucursal_base, ${f}_fecha`).join(',\n  ')}`;

/** Propiedad → columna (las firmas aparte). */
const CAMPOS = Object.freeze({
  origenId: 'origen_id',
  destinoId: 'destino_id',
  sku: 'sku',
  nombre: 'nombre',
  talla: 'talla',
  pares: 'pares',
  nota: 'nota',
  paraUsuarioId: 'para_usuario_id',
  estado: 'estado',
});

const firmaDe = (f, prefijo) =>
  f[`${prefijo}_usuario`] === null
    ? null
    : { usuario: f[`${prefijo}_usuario`], nombre: f[`${prefijo}_nombre`], sucursalBase: f[`${prefijo}_sucursal_base`], fecha: f[`${prefijo}_fecha`] };

const aEntidad = (f) =>
  normalizarTraspaso({
    folio: f.folio,
    origenId: f.origen_id,
    destinoId: f.destino_id,
    sku: f.sku,
    nombre: f.nombre,
    talla: f.talla,
    pares: f.pares,
    nota: f.nota,
    paraUsuarioId: f.para_usuario_id,
    estado: f.estado,
    envio: firmaDe(f, 'envio'),
    recepcion: firmaDe(f, 'recepcion'),
    cancelacion: firmaDe(f, 'cancelacion'),
  });

/** Firma normalizada → 4 valores de columna (null si no hay firma). */
const valoresFirma = (firma) => (firma ? [firma.usuario, firma.nombre, firma.sucursalBase, aFecha(firma.fecha)] : [null, null, null, null]);

/**
 * @param {import('pg').Pool|import('pg').PoolClient} ejecutor
 * @param {import('./_comun.js').ContextoRepositorio} contexto
 * @returns {import('../../../aplicacion/puertos/repositorio-traspasos.js').RepositorioTraspasos}
 */
export function crearRepositorioTraspasos(ejecutor, { paraActualizar = '' } = {}) {
  return {
    async crear(datos) {
      const t = normalizarTraspaso(datos);
      const filas = await consultar(
        ejecutor,
        `INSERT INTO traspasos (${COLUMNAS})
         SELECT $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22
          WHERE NOT EXISTS (SELECT 1 FROM traspasos WHERE folio = $1)
         RETURNING ${COLUMNAS}`,
        [
          t.folio,
          t.origenId,
          t.destinoId,
          t.sku,
          t.nombre,
          t.talla,
          t.pares,
          t.nota,
          t.paraUsuarioId,
          t.estado,
          ...valoresFirma(t.envio),
          ...valoresFirma(t.recepcion),
          ...valoresFirma(t.cancelacion),
        ],
      );
      if (!filas.length) throw new ErrorConflicto(`El folio ${t.folio} ya existe.`);
      return aEntidad(filas[0]);
    },

    async obtener(folio) {
      const fila = await consultarUno(ejecutor, `SELECT ${COLUMNAS} FROM traspasos WHERE folio = $1${paraActualizar}`, [String(folio ?? '')]);
      return fila ? aEntidad(fila) : null;
    },

    async actualizar(folio, cambios = {}) {
      const clave = String(folio ?? '');
      const n = normalizarTraspaso(cambios); // misma normalización que el simulado, campo por campo
      const sets = [];
      const valores = [clave];
      for (const [propiedad, columna] of Object.entries(CAMPOS)) {
        if (cambios[propiedad] === undefined) continue;
        valores.push(n[propiedad]);
        sets.push(`${columna} = $${valores.length}`);
      }
      for (const firma of FIRMAS) {
        if (cambios[firma] === undefined) continue;
        const [usuario, nombre, base, fecha] = valoresFirma(normalizarFirma(cambios[firma]));
        for (const [sufijo, valor] of [['usuario', usuario], ['nombre', nombre], ['sucursal_base', base], ['fecha', fecha]]) {
          valores.push(valor);
          sets.push(`${firma}_${sufijo} = $${valores.length}`);
        }
      }
      const haciaFinal = cambios.estado !== undefined && ESTADOS_FINALES.includes(n.estado);
      const fila = await consultarUno(
        ejecutor,
        `UPDATE traspasos SET ${sets.length ? sets.join(', ') : 'folio = folio'}
          WHERE folio = $1${haciaFinal ? ` AND estado = 'En tránsito'` : ''}
         RETURNING ${COLUMNAS}`,
        valores,
      );
      if (fila) return aEntidad(fila);
      const actual = await consultarUno(ejecutor, 'SELECT estado FROM traspasos WHERE folio = $1', [clave]);
      if (!actual) throw new ErrorNoEncontrado('M-GEN-09');
      // Solo llega aquí si el traspaso ya no estaba en tránsito (misma respuesta que exigirEnTransito).
      throw new ErrorConflicto(`Este traspaso ya fue ${actual.estado.toLowerCase()}.`, { estado: actual.estado, folio: clave });
    },

    async listar({ sucursalIds, estado } = {}) {
      let sucursales = null; // null = todas; coincide con origen o destino
      if (Array.isArray(sucursalIds)) {
        sucursales = sucursalIds.map(idEntero).filter((x) => x !== null);
        if (!sucursales.length) return [];
      }
      if (estado && !ESTADOS_TRASPASO.includes(estado)) return [];
      const filas = await consultar(
        ejecutor,
        `SELECT ${COLUMNAS} FROM traspasos
          WHERE ($1::int[] IS NULL OR origen_id = ANY($1) OR destino_id = ANY($1))
            AND ($2::estado_traspaso IS NULL OR estado = $2)
          ORDER BY length(folio) DESC, folio DESC`,
        [listaOpcional(sucursales), estado || null],
      );
      return filas.map(aEntidad);
    },
  };
}
