// Utilidades compartidas por los repositorios PostgreSQL (dueño: backend/02).
// Plantilla de repositorio y convenciones: docs/contratos/postgres.md §4–§8.
import { redondearDinero } from '../../../dominio/reglas-negocio/formato.js';
import { traducirError } from '../errores.js';

/**
 * Contexto con el que `index.js` crea cada repositorio.
 * @typedef {Object} ContextoRepositorio
 * @property {boolean} enTransaccion true si el ejecutor es el cliente de una unidad de trabajo
 * @property {string} paraActualizar ' FOR UPDATE' dentro de una transacción, '' fuera (DB-06)
 */

/**
 * Ejecuta una consulta PARAMETRIZADA y devuelve las filas. Traduce los errores de PostgreSQL.
 * @param {import('pg').Pool|import('pg').PoolClient} ejecutor pool o cliente de la transacción
 * @param {string} texto SQL con $1, $2… (nunca concatenes valores)
 * @param {unknown[]} [valores]
 * @param {{ restricciones?: object }} [opciones] ver errores.js
 * @returns {Promise<object[]>}
 */
export async function consultar(ejecutor, texto, valores = [], opciones) {
  try {
    const { rows } = await ejecutor.query(texto, valores);
    return rows;
  } catch (error) {
    throw traducirError(error, opciones);
  }
}

/** Igual que `consultar`, pero devuelve la primera fila o `null`. */
export async function consultarUno(ejecutor, texto, valores, opciones) {
  const filas = await consultar(ejecutor, texto, valores, opciones);
  return filas[0] ?? null;
}

/** Ejecuta y devuelve `rowCount` (UPDATE/DELETE sin RETURNING). */
export async function ejecutarConteo(ejecutor, texto, valores = [], opciones) {
  try {
    const { rowCount } = await ejecutor.query(texto, valores);
    return rowCount ?? 0;
  } catch (error) {
    throw traducirError(error, opciones);
  }
}

// ── Dinero: pesos (dominio, 2 decimales) ↔ centavos (columna integer/bigint) ────────────────
/** 1299.5 → 129950. Usa el mismo redondeo que el dominio antes de convertir. */
export function aCentavos(pesos) {
  if (pesos === null || pesos === undefined) return null;
  return Math.round(redondearDinero(pesos) * 100);
}

/** 129950 → 1299.5 */
export function aPesos(centavos) {
  if (centavos === null || centavos === undefined) return null;
  return redondearDinero(Number(centavos) / 100);
}

// ── Fechas: siempre `timestamptz` en UTC; el dominio recibe Date ───────────────────────────
/** Acepta Date, texto ISO o milisegundos y devuelve Date (o null). Para enviar a PostgreSQL. */
export function aFecha(valor) {
  if (valor === null || valor === undefined || valor === '') return null;
  const fecha = valor instanceof Date ? valor : new Date(valor);
  if (Number.isNaN(fecha.getTime())) throw new TypeError(`Fecha inválida: ${valor}`);
  return fecha;
}

// ── Filas ───────────────────────────────────────────────────────────────────────────────────
const aCamel = (texto) => texto.replace(/_([a-z0-9])/g, (_, c) => c.toUpperCase());

/**
 * `{ sucursal_id: 1, creado_en: … }` → `{ sucursalId: 1, creadoEn: … }`. Paso previo a
 * `normalizar<Entidad>` del dominio: un repositorio NUNCA devuelve la fila cruda.
 */
export function filaACamel(fila) {
  if (!fila) return fila;
  return Object.fromEntries(Object.entries(fila).map(([k, v]) => [aCamel(k), v]));
}

/** Arreglo vacío o ausente → null (para filtros opcionales `= ANY($n)`). */
export function listaOpcional(lista) {
  return Array.isArray(lista) && lista.length ? lista : null;
}

// ── Repositorios aún no implementados (fase 1) ──────────────────────────────────────────────
/**
 * Repositorio cuyos métodos existen (pasan `faltantes()`) y fallan con un mensaje claro.
 * @param {string} puerto p. ej. 'ventas'
 * @param {readonly string[]} metodos METODOS del puerto
 * @param {string} agente p. ej. 'backend/06'
 * @param {string} [prefijo] 'repos' o '' (para almacenFotos)
 */
export function crearNoImplementado(puerto, metodos, agente, prefijo = 'repos') {
  const ruta = prefijo ? `${prefijo}.${puerto}` : puerto;
  return Object.freeze(
    Object.fromEntries(
      metodos.map((m) => [
        m,
        async () => {
          throw Object.assign(new Error(`No implementado: ${ruta}.${m} (${agente})`), { noImplementado: true });
        },
      ]),
    ),
  );
}
