// Datos de pantalla de P1–P3 (agente 06). Funciones puras: arman lo que pintan las vistas EJS a partir de lo
// que devuelven los casos de uso. Las prueba pruebas/unitarias/catalogo/modelos-vista.test.js.
import { contarActivos, escribir, leer as leerFiltros } from '../../../dominio/reglas-campos/filtros-catalogo.js';
import { dinero } from '../../../dominio/reglas-negocio/formato.js';
import { buscarSucursal, seleccionInicial, vistaDetalle } from '../../publico/js/catalogo/seleccion.js';
import { listaChips, textoConteo } from '../../publico/js/catalogo/chips.js';

/** Primer valor de un parámetro de la URL (si viene repetido). */
export const primero = (v) => (Array.isArray(v) ? v[v.length - 1] : v);

/** JSON seguro para un <script type="application/json"> (no puede cerrar la etiqueta). */
export function jsonSeguro(datos) {
  return JSON.stringify(datos).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

/**
 * Filtros F6 de la URL con las sucursales ya resueltas a **nombres** de sucursales activas (acepta ids o nombres).
 * @returns {{ filtros: object, sucursales: object[] }}
 */
export function filtrosDeUrl(consulta, activas) {
  const filtros = leerFiltros(consulta);
  const sucursales = [];
  for (const v of filtros.suc) {
    const s = buscarSucursal(activas, v);
    if (s && !sucursales.includes(s)) sucursales.push(s);
  }
  return { filtros: { ...filtros, suc: sucursales.map((s) => s.nombre) }, sucursales };
}

/** Chips de filtros activos: { clave, valor, texto, href } (href = la URL sin ese filtro, funciona sin JS). */
export function chipsActivos(filtros) {
  const sin = (k, valor) => {
    const copia = { ...filtros };
    if (Array.isArray(copia[k])) copia[k] = copia[k].filter((v) => String(v) !== String(valor));
    else copia[k] = k === 'min' || k === 'max' ? null : false;
    const q = escribir(copia);
    return `/catalogo${q ? `?${q}` : ''}`;
  };
  return listaChips(filtros, dinero).map((c) => ({ ...c, href: sin(c.clave, c.valor) }));
}

export { textoConteo };

/**
 * P2: todo lo que pinta catalogo.ejs.
 * @param {{ todos: object, filtrado: object, opciones: object, consulta: object }} p
 *   todos    = consultarCatalogo sin filtros (todos los modelos)
 *   filtrado = consultarCatalogo con los filtros de la URL
 *   opciones = consultarFiltros
 */
export function vistaCatalogo({ todos, filtrado, opciones, consulta }) {
  const { filtros, sucursales } = filtrosDeUrl(consulta, opciones.sucursales);
  const visibles = new Set(filtrado.productos.map((p) => p.sku));
  const tarjetas = [
    ...filtrado.productos.map((p) => ({ producto: p, visible: true })),
    ...todos.productos.filter((p) => !visibles.has(p.sku)).map((p) => ({ producto: p, visible: false })),
  ];
  const conteoSucursal = (id) => todos.productos.filter((p) => p.sucursales.some((s) => String(s.sucursalId) === String(id))).length;
  return {
    filtros,
    tarjetas,
    total: filtrado.total,
    totalModelos: todos.totalModelos,
    textoConteo: textoConteo(filtrado.total, todos.totalModelos),
    chips: chipsActivos(filtros),
    activos: contarActivos(filtros),
    sucursalPreseleccionada: sucursales.length === 1 ? sucursales[0].nombre : null,
    opciones: {
      ...opciones,
      sucursales: opciones.sucursales.map((s) => ({ ...s, conteo: conteoSucursal(s.id) })),
    },
    datos: {
      productos: todos.productos,
      sucursales: opciones.sucursales,
      masVendidos: todos.masVendidos,
      totalModelos: todos.totalModelos,
    },
  };
}

/**
 * P3: estado inicial (servidor) con las mismas reglas que el navegador (publico/js/catalogo/seleccion.js).
 * @param {{ detalle: { producto, anticipoSugerido }, activas: { id, nombre }[], consulta: object }} p
 */
export function vistaDetalleInicial({ detalle, activas, consulta }) {
  const seleccion = seleccionInicial(detalle.producto, activas, { suc: primero(consulta.suc), talla: primero(consulta.talla) });
  return {
    producto: detalle.producto,
    anticipoSugerido: detalle.anticipoSugerido,
    activas,
    seleccion,
    vista: vistaDetalle(detalle.producto, activas, seleccion),
    datos: { producto: detalle.producto, anticipoSugerido: detalle.anticipoSugerido, activas, seleccion },
  };
}
