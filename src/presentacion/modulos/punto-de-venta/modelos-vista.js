// Modelo de vista de K3 (agente 10). Funciones puras: pruebas/unitarias/punto-de-venta/vistas.test.js.
import { FORMAS_PAGO, FORMA_PAGO_PREDETERMINADA } from '../../../dominio/entidades/venta.js';
import { mensaje } from '../../../dominio/mensajes.js';

export { jsonSeguro } from '../apartados/modelos-vista.js';

/** Textos literales de K3 (§8.2) y los propios de la pantalla. Las plantillas usan {clave}. */
export const TEXTOS_K3 = Object.freeze({
  titulo: 'Punto de venta',
  subtituloAdmin: 'Elige la sucursal en la que se realiza la venta',
  subtitulo: 'Mostrando existencias de tu sucursal asignada',
  productos: 'Productos con existencia',
  vacio: 'No hay productos con existencia que coincidan en esta sucursal.',
  vacioTexto: 'Prueba con otro SKU, nombre o marca.',
  todoEnTicket: 'Todo está en el ticket',
  ticket: 'Ticket',
  ticketVacio: 'El ticket está vacío.',
  totalAPagar: 'Total a pagar',
  cobrar: 'Cobrar y finalizar venta',
  verTicket: 'Ver ticket ({n})',
  exito: 'Venta realizada. Folio {folio} · {total} · {formaPago}',
  sinConexion: 'Sin conexión: la venta se guardó en este equipo y se enviará al recuperar la red.',
  cambiarSucursalTitulo: 'Cambiar de sucursal',
  cambiarSucursal: 'El ticket tiene artículos de {actual}. Al cambiar a {nueva} se vaciará el ticket. ¿Continuar?',
  cambiarSucursalAceptar: 'Cambiar y vaciar ticket',
  ticketSinArticulos: mensaje('M-VE-01'),
});

/** Sustituye {clave} por su valor (mismo algoritmo que /js/punto-de-venta/punto-de-venta.js). */
export function rellenar(plantilla, datos) {
  return plantilla.replace(/\{(\w+)\}/g, (_, c) => String(datos[c] ?? ''));
}

/**
 * Datos que se incrustan en la página para /js/punto-de-venta/punto-de-venta.js.
 * @param {{ datos: { sucursal, productos, marcas, sucursales }, contexto: object }} args
 */
export function vistaPuntoDeVenta({ datos, contexto }) {
  const esAdmin = contexto?.rol === 'admin';
  return {
    rol: contexto?.rol ?? null,
    esAdmin,
    sucursal: { id: datos.sucursal.id, nombre: datos.sucursal.nombre },
    sucursales: datos.sucursales.map((s) => ({ id: s.id, nombre: s.nombre })),
    productos: datos.productos,
    marcas: datos.marcas,
    formasPago: [...FORMAS_PAGO],
    formaPagoPredeterminada: FORMA_PAGO_PREDETERMINADA,
    subtitulo: esAdmin ? TEXTOS_K3.subtituloAdmin : TEXTOS_K3.subtitulo,
    textos: { ...TEXTOS_K3 },
  };
}
