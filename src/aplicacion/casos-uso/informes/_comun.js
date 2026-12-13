// Piezas comunes de los casos de uso de Informes (agente 12). K1 es de admin y encargado (§4.1):
// admin ve todas las sucursales; el encargado, solo su sucursal de trabajo (6.10).
import { exigirPantalla } from '../../../dominio/permisos.js';
import { leerPeriodo } from '../../../dominio/reglas-campos/filtros-panel.js';
import { rangoPeriodo } from '../../../dominio/reglas-negocio/fechas.js';

export const mismo = (a, b) => a !== null && a !== undefined && b !== null && b !== undefined && String(a) === String(b);

export const TODAS_LAS_SUCURSALES = 'Todas las sucursales';

/**
 * `limite` del ranking completo (CSV). El puerto no tiene "sin límite": se pide el máximo entero seguro
 * (en PostgreSQL, `LIMIT 9007199254740991` es válido para `bigint`).
 */
export const SIN_LIMITE = Number.MAX_SAFE_INTEGER;

/** 403 (M-PERM-01) si el rol no ve Informes. */
export function exigirInformes(contexto) {
  exigirPantalla(contexto?.rol, 'informes');
}

/** Filtro de sucursales del puerto: `null` = todas (admin); lista = las visibles (encargado). */
export function sucursalesDelFiltro(contexto) {
  return contexto?.sucursalIdsVisibles === null ? null : [...(contexto?.sucursalIdsVisibles ?? [])];
}

/** "Todas las sucursales" (admin) o el nombre de la sucursal de trabajo. */
export function alcanceDe(contexto) {
  if (contexto?.sucursalIdsVisibles === null) return TODAS_LAS_SUCURSALES;
  return contexto?.sucursalTrabajo?.nombre ?? contexto?.sucursalesVisibles?.[0]?.nombre ?? '';
}

/** ¿El registro es de una sucursal visible? */
export function esVisible(contexto, sucursalId) {
  const ids = sucursalesDelFiltro(contexto);
  return ids === null || ids.some((id) => mismo(id, sucursalId));
}

/** Nombre de una sucursal por id. */
export function nombreSucursal(sucursales, id) {
  return sucursales.find((s) => mismo(s.id, id))?.nombre ?? '';
}

/**
 * Periodo F12 (`hoy` por omisión; un valor inválido vuelve a `hoy`) y su rango [desde, hasta).
 * @returns {{ periodo: 'hoy'|'7'|'30'|'todo', desde: string|null, hasta: string, etiqueta: string }}
 */
export function resolverPeriodo(periodo, ahora) {
  const { periodo: clave } = leerPeriodo({ periodo });
  return { periodo: clave, ...rangoPeriodo(clave, ahora) };
}
