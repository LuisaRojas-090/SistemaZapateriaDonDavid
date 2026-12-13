// P2 Catálogo: chips de filtros activos y texto "n de m modelos" (agente 06).
// Módulo puro y sin importaciones: lo usan el servidor (modulos/catalogo/modelos-vista.js) y el navegador
// (catalogo.js), así los dos pintan los mismos textos. `dinero` se recibe del formato del dominio.

const CLAVES_LISTA = ['marca', 'cat', 'gen', 'tal', 'suc', 'mat'];

/**
 * Filtros F6 normalizados → chips `{ clave, valor, texto }` en el orden del panel.
 * @param {object} filtros resultado de leer() de reglas-campos/filtros-catalogo.js (suc con nombres)
 * @param {(n: number) => string} dinero
 */
export function listaChips(filtros, dinero) {
  const chips = [];
  for (const k of CLAVES_LISTA) {
    for (const v of filtros[k] ?? []) chips.push({ clave: k, valor: String(v), texto: k === 'tal' ? `Talla ${v}` : String(v) });
  }
  if (filtros.min !== null && filtros.min !== undefined) chips.push({ clave: 'min', valor: String(filtros.min), texto: `Precio mínimo: ${dinero(filtros.min)}` });
  if (filtros.max !== null && filtros.max !== undefined) chips.push({ clave: 'max', valor: String(filtros.max), texto: `Precio máximo: ${dinero(filtros.max)}` });
  if (filtros.solo) chips.push({ clave: 'solo', valor: '1', texto: 'Solo con existencia' });
  if (filtros.top) chips.push({ clave: 'top', valor: '1', texto: 'Solo más vendidos' });
  return chips;
}

/** "n de m modelos". */
export const textoConteo = (n, m) => `${n} de ${m} ${m === 1 ? 'modelo' : 'modelos'}`;
