// Modelo de vista de K2 (agente 08). Funciones puras: pruebas/unitarias/inventario/vistas.test.js.
import { claveNombreSucursal } from '../../../dominio/entidades/sucursal.js';
import { TITULOS } from '../../../dominio/reglas-campos/producto.js';

export { jsonSeguro } from '../apartados/modelos-vista.js';

/** Textos de K2 (los de la matriz y las fotos vienen de F5 en el dominio). */
export const TEXTOS_K2 = Object.freeze({
  titulo: 'Inventario',
  encabezado: 'Productos en inventario',
  vacioTitulo: 'No hay productos con existencia.',
  vacioTexto: 'Usa “Agregar producto”.',
  titulos: TITULOS,
  // Plantillas de las confirmaciones (las rellena el navegador con rellenar()).
  desmarcadas: 'Se darán de baja las existencias en: {sucursales}. ¿Continuar?',
  eliminar: '¿Dar de baja todas las existencias de {modelo} en {sucursales}? El modelo seguirá en el catálogo como agotado. Para quitarlo de una sola sucursal usa Editar y desmárcala.',
});

/** Sustituye {clave} por su valor (mismo algoritmo que /js/inventario/panel.js). */
export function rellenar(plantilla, datos) {
  return plantilla.replace(/\{(\w+)\}/g, (_, c) => String(datos[c] ?? ''));
}

/** "Se darán de baja las existencias en: … ¿Continuar?" (edición, K2). */
export const textoDesmarcadas = (nombres) => rellenar(TEXTOS_K2.desmarcadas, { sucursales: nombres.join(', ') });

/** Confirmación de peligro de "Eliminar" (K2 / 6.15). */
export const textoEliminar = (modelo, nombres) => rellenar(TEXTOS_K2.eliminar, { modelo, sucursales: nombres.join(', ') });

/**
 * `?nuevo=1&suc=<sucursal>` (lo usa Sucursales): abre el alta con esa sucursal marcada solo si el usuario la
 * maneja (por nombre sin acentos/mayúsculas o por id). Sin `suc` válido abre el alta sin marcar (el encargado
 * siempre lleva la suya marcada).
 * @returns {{ abrir: boolean, sucursalId: any|null }}
 */
export function abrirAlta(query = {}, manejables = []) {
  if (String(query.nuevo ?? '') !== '1') return { abrir: false, sucursalId: null };
  const pedido = String(query.suc ?? '').trim();
  if (!pedido) return { abrir: true, sucursalId: null };
  const clave = claveNombreSucursal(pedido);
  const s = manejables.find((x) => String(x.id) === pedido || claveNombreSucursal(x.nombre) === clave);
  return { abrir: true, sucursalId: s ? s.id : null };
}

/** Datos que se incrustan en la página para /js/inventario/panel.js. */
export function vistaInventario({ listado, contexto, query }) {
  const rol = contexto?.rol;
  return {
    productos: listado.productos,
    indicadores: listado.indicadores,
    sucursales: listado.sucursales.map((s) => ({ id: s.id, nombre: s.nombre })),
    sugerencias: listado.sugerencias,
    rol,
    puedeFotos: rol === 'admin',
    sucursalTrabajo: contexto?.sucursalTrabajo ? { id: contexto.sucursalTrabajo.id, nombre: contexto.sucursalTrabajo.nombre } : null,
    alta: abrirAlta(query, listado.sucursales),
    textos: { titulos: TITULOS, desmarcadas: TEXTOS_K2.desmarcadas, eliminar: TEXTOS_K2.eliminar },
  };
}
