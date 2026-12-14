// Modelo de vista de K6 Movimientos (agente 11). Funciones puras: pruebas/unitarias/movimientos/vistas.test.js.
import { NOMBRES_ROL } from '../../../dominio/entidades/usuario.js';

export { jsonSeguro } from '../apartados/modelos-vista.js';

/** Textos literales de K6 (§8.2) y los propios de la pantalla. */
export const TEXTOS_K6 = Object.freeze({
  titulo: 'Movimientos y bitácora',
  texto: 'Todos los movimientos de todas las sucursales: quién los hizo, desde qué sucursal base y dónde. Solo lectura.',
  vacio: 'No hay movimientos con ese filtro.',
  vacioTexto: 'Cambia la sucursal, el empleado o el tipo para ver más.',
  cargarMas: 'Cargar más',
  contador: 'Mostrando {mostrados} de {total}',
  filtrar: 'Filtrar',
  limpiar: 'Quitar filtros',
});

/**
 * Partes de texto de una tarjeta de movimiento (§8.2 K6). Las mismas reglas usa /js/movimientos/movimientos.js.
 * - título: "modelo · talla N × n" o el motivo si no hay producto
 * - hecho por: "Hecho por **Nombre** (usuario · Rol · sucursal base: X) · fecha"
 * - dónde: "En sucursal: **X** → destino: **Y** · recibe: **Z**" (destino y recibe solo si hay)
 */
export function partesMovimiento(m) {
  const conProducto = Boolean(m.sku);
  const titulo = conProducto ? `${m.nombreProducto || m.sku} · talla ${m.talla ?? '—'} × ${m.pares ?? 0}` : m.motivo;
  return {
    titulo,
    motivo: conProducto ? m.motivo : '',
    autor: { nombre: m.nombre, detalle: `(${m.usuario} · ${NOMBRES_ROL[m.rol] ?? m.rol} · sucursal base: ${m.sucursalBase || '—'})` },
    sucursal: m.sucursal || '—',
    destino: m.destino || '',
    recibe: m.recibe || '',
  };
}

/** Datos incrustados en la página para /js/movimientos/movimientos.js. */
export function vistaMovimientos(r) {
  return {
    movimientos: r.movimientos,
    total: r.total,
    pagina: r.pagina,
    porPagina: r.porPagina,
    hayMas: r.hayMas,
    empleados: r.empleados,
    sucursales: r.sucursales,
    filtros: r.filtros,
    nombresRol: { ...NOMBRES_ROL },
    textos: { ...TEXTOS_K6 },
  };
}
