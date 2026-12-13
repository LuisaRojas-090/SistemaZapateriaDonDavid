// P3 Detalle: reglas de selección de sucursal y talla (agente 06).
// Módulo puro (sin DOM): lo usan el servidor (modulos/catalogo/rutas.js, para pintar el estado inicial) y el
// navegador (detalle.js, para actualizar sin recargar). Así las dos pinturas salen de la misma lógica.
//
// Entradas:
//   producto  ProductoCatalogo + todasLasTallas (api.md §4.2). producto.sucursales = activas con al menos un par.
//   activas   { id, nombre }[]: TODAS las sucursales activas (las que no tienen existencia se muestran deshabilitadas).
//   seleccion { sucursalId, talla } (sucursalId = null si el modelo está agotado).

const mismo = (a, b) => a !== null && a !== undefined && b !== null && b !== undefined && String(a) === String(b);
const clave = (t) => String(t ?? '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('es-MX');

/** Sucursal por id o por nombre (sin distinguir mayúsculas). */
export function buscarSucursal(lista, valor) {
  if (valor === undefined || valor === null || String(valor).trim() === '') return null;
  return lista.find((s) => mismo(s.id, String(valor).trim())) ?? lista.find((s) => clave(s.nombre) === clave(valor)) ?? null;
}

/** Tallas con al menos un par del modelo en una sucursal activa. */
export function tallasEn(producto, sucursalId) {
  const s = (producto.sucursales ?? []).find((x) => mismo(x.sucursalId, sucursalId));
  return s ? s.tallas.filter((t) => t.pares > 0).map((t) => t.talla) : [];
}

const conExistencia = (producto, sucursalId) => tallasEn(producto, sucursalId).length > 0;

/**
 * Selección inicial (§8.1 P3): sucursal de `?suc` si es válida y tiene existencia; si no, la primera que tenga la
 * talla de `?talla`; si no, la primera con existencia. Talla: `?talla` (si es del modelo) o la primera disponible en
 * esa sucursal.
 * @param {{ suc?: string, talla?: string|number }} url
 * @returns {{ sucursalId: any, talla: number|null }}
 */
export function seleccionInicial(producto, activas, { suc, talla } = {}) {
  const todas = producto.todasLasTallas ?? producto.tallas ?? [];
  const tallaUrl = talla !== undefined && talla !== null && String(talla).trim() !== '' && todas.includes(Number(talla)) ? Number(talla) : null;
  const pedida = buscarSucursal(activas, suc);
  const ordenadas = activas.filter((s) => conExistencia(producto, s.id));

  let sucursal = null;
  if (pedida && conExistencia(producto, pedida.id)) sucursal = pedida;
  else if (tallaUrl !== null) sucursal = ordenadas.find((s) => tallasEn(producto, s.id).includes(tallaUrl)) ?? null;
  if (!sucursal) sucursal = ordenadas[0] ?? null;

  const elegida = tallaUrl ?? (sucursal ? tallasEn(producto, sucursal.id)[0] : null) ?? null;
  return { sucursalId: sucursal ? sucursal.id : null, talla: elegida };
}

/** Cambio de sucursal: si la talla actual no existe en la sucursal elegida, se elige su primera talla disponible. */
export function cambiarSucursal(producto, seleccion, sucursalId) {
  if (!conExistencia(producto, sucursalId)) return seleccion; // las sucursales sin existencia están deshabilitadas
  const disponibles = tallasEn(producto, sucursalId);
  return { sucursalId, talla: disponibles.includes(seleccion.talla) ? seleccion.talla : disponibles[0] };
}

/** Cambio de talla: siempre se permite (las tachadas siguen siendo seleccionables). */
export function cambiarTalla(producto, seleccion, talla) {
  const t = Number(talla);
  return (producto.todasLasTallas ?? []).includes(t) ? { ...seleccion, talla: t } : seleccion;
}

/** URL de P4 Apartar. */
export function urlApartar(sku, talla, nombreSucursal) {
  return `/apartar/${encodeURIComponent(sku)}?${new URLSearchParams({ talla: String(talla), suc: nombreSucursal })}`;
}

/** Query de P3 para la selección (`?suc=<nombre>&talla=N`). */
export function queryDetalle(activas, seleccion) {
  const p = new URLSearchParams();
  const s = buscarSucursal(activas, seleccion.sucursalId);
  if (s) p.set('suc', s.nombre);
  if (seleccion.talla !== null && seleccion.talla !== undefined) p.set('talla', String(seleccion.talla));
  return p.toString();
}

/**
 * Todo lo que se pinta según la selección (textos de la §8.1 P3).
 * @returns {{ sucursales: object[], tituloTallas: string, tallas: object[], sugerencia: object|null, boton: object, query: string }}
 */
export function vistaDetalle(producto, activas, seleccion) {
  const { sucursalId, talla } = seleccion;
  const elegida = buscarSucursal(activas, sucursalId);
  const enElegida = elegida ? tallasEn(producto, elegida.id) : [];

  const sucursales = activas.map((s) => {
    const tallas = tallasEn(producto, s.id);
    let insignia;
    if (!tallas.length || talla === null) insignia = { texto: 'Agotado', tono: 'peligro' };
    else if (tallas.includes(talla)) insignia = { texto: `Talla ${talla} disponible`, tono: 'exito' };
    else insignia = { texto: `Sin talla ${talla}`, tono: 'advertencia' };
    return {
      id: s.id,
      nombre: s.nombre,
      marcada: mismo(s.id, sucursalId),
      deshabilitada: tallas.length === 0,
      insignia,
      texto: tallas.length ? `Tallas: ${tallas.join(' · ')}` : null,
    };
  });

  const tallas = (producto.todasLasTallas ?? []).map((t) => ({ talla: t, presionada: t === talla, disponible: enElegida.includes(t) }));

  let sugerencia = null;
  if (elegida && talla !== null && !enElegida.includes(talla)) {
    const otras = activas.filter((s) => !mismo(s.id, elegida.id) && tallasEn(producto, s.id).includes(talla));
    if (otras.length) sugerencia = { talla, texto: `La talla ${talla} sí está en otra sucursal:`, sucursales: otras.map((s) => ({ id: s.id, nombre: s.nombre })) };
  }

  let boton;
  if (!producto.disponible || !elegida) boton = { habilitado: false, texto: 'Modelo agotado', href: null };
  else if (talla !== null && enElegida.includes(talla)) boton = { habilitado: true, texto: `Apartar talla ${talla} en ${elegida.nombre}`, href: urlApartar(producto.sku, talla, elegida.nombre) };
  else boton = { habilitado: false, texto: `Talla ${talla} agotada en ${elegida.nombre}`, href: null };

  return {
    sucursales,
    tituloTallas: elegida ? `Talla (MX) en ${elegida.nombre}` : 'Talla (MX)',
    tallas,
    sugerencia,
    boton,
    query: queryDetalle(activas, seleccion),
  };
}
