// F6 Filtros del catálogo (P1, P2). Los filtros viajan en la URL:
// buscar, cat, gen, mat, marca, tal, suc, min, max, solo=1, top=1, ord
import { TALLAS_FILTRO_CATALOGO } from '../reglas-negocio/configuracion.js';
import { ORDENES_CATALOGO, ORDEN_PREDETERMINADO } from '../reglas-negocio/catalogo.js';
import { definirReglas, leerFiltros } from './motor.js';

export const FORMULARIO = Object.freeze({ clave: 'F6', titulo: 'Filtros del catálogo' });

const lista = (v) =>
  v === undefined || v === null || v === ''
    ? []
    : (Array.isArray(v) ? v : String(v).split(',')).map((x) => String(x).trim()).filter(Boolean);

export const reglas = definirReglas({
  buscar: { etiqueta: 'Buscar', control: 'busqueda', minimo: 0, maximo: 60, transformar: ['recortar'], placeholder: 'Buscar por modelo, material o SKU' },
  cat: { etiqueta: 'Categoría', control: 'casillas', tipo: 'array' },
  gen: { etiqueta: 'Género', control: 'casillas', tipo: 'array' },
  mat: { etiqueta: 'Material', control: 'casillas', tipo: 'array' },
  marca: { etiqueta: 'Marca', control: 'casillas', tipo: 'array' },
  tal: { etiqueta: 'Talla MX', control: 'botones', tipo: 'array', opciones: TALLAS_FILTRO_CATALOGO.map(String) },
  suc: { etiqueta: 'Disponible en sucursal (para apartar)', control: 'casillas', tipo: 'array' },
  min: {
    etiqueta: 'Precio mínimo',
    control: 'numero',
    tipo: 'number',
    minimo: 0,
    paso: 50,
    placeholder: (c) => (c.precioMin !== undefined ? String(c.precioMin) : 'Mínimo'),
  },
  max: {
    etiqueta: 'Precio máximo',
    control: 'numero',
    tipo: 'number',
    minimo: 0,
    paso: 50,
    placeholder: (c) => (c.precioMax !== undefined ? String(c.precioMax) : 'Máximo'),
  },
  solo: { etiqueta: 'Solo con existencia', control: 'casilla', tipo: 'boolean' },
  top: { etiqueta: 'Solo más vendidos', control: 'casilla', tipo: 'boolean' },
  ord: {
    etiqueta: 'Ordenar',
    control: 'selector',
    opciones: Object.entries(ORDENES_CATALOGO).map(([valor, etiqueta]) => ({ valor, etiqueta })),
    porOmision: ORDEN_PREDETERMINADO,
  },
});

/**
 * Lee los filtros de la URL (objeto de query o URLSearchParams). Valores inválidos se ignoran.
 * Si mínimo > máximo se intercambian.
 * @returns {import('../reglas-negocio/catalogo.js').FiltrosCatalogo}
 */
export function leer(consulta = {}) {
  const obtener = (k) => {
    if (typeof consulta.getAll === 'function') {
      const todos = consulta.getAll(k);
      return todos.length > 1 ? todos : todos[0];
    }
    return consulta[k];
  };
  const datos = {};
  for (const k of Object.keys(reglas)) {
    const v = obtener(k);
    datos[k] = reglas[k].tipo === 'array' ? lista(v) : v;
  }
  const f = leerFiltros(reglas, datos);
  f.tal = f.tal.map(Number);
  if (f.min !== null && f.max !== null && f.min > f.max) [f.min, f.max] = [f.max, f.min];
  return f;
}

/** Escribe los filtros como query string (sin los vacíos ni el orden predeterminado). */
export function escribir(filtros = {}) {
  const p = new URLSearchParams();
  if (filtros.buscar) p.set('buscar', filtros.buscar);
  for (const k of ['cat', 'gen', 'mat', 'marca', 'tal', 'suc']) {
    const v = lista(filtros[k]);
    if (v.length) p.set(k, v.join(','));
  }
  if (filtros.min !== null && filtros.min !== undefined && filtros.min !== '') p.set('min', String(filtros.min));
  if (filtros.max !== null && filtros.max !== undefined && filtros.max !== '') p.set('max', String(filtros.max));
  if (filtros.solo) p.set('solo', '1');
  if (filtros.top) p.set('top', '1');
  if (filtros.ord && filtros.ord !== ORDEN_PREDETERMINADO) p.set('ord', filtros.ord);
  return p.toString();
}

/** Cantidad de filtros activos (botón "Filtros (n)"). */
export function contarActivos(filtros = {}) {
  let n = 0;
  for (const k of ['cat', 'gen', 'mat', 'marca', 'tal', 'suc']) n += lista(filtros[k]).length;
  if (filtros.min !== null && filtros.min !== undefined) n += 1;
  if (filtros.max !== null && filtros.max !== undefined) n += 1;
  if (filtros.solo) n += 1;
  if (filtros.top) n += 1;
  return n;
}
