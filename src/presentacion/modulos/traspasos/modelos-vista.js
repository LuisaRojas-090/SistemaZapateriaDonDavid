// Modelo de vista de K5 Traspasos (agente 11). Funciones puras: pruebas/unitarias/traspasos/vistas.test.js.
import { mensaje } from '../../../dominio/mensajes.js';

export { jsonSeguro } from '../apartados/modelos-vista.js';

/** Textos literales de K5 (§8.2, §10) y los propios de la pantalla. Las plantillas usan {clave}. */
export const TEXTOS_K5 = Object.freeze({
  titulo: 'Traspasos entre sucursales',
  texto: 'Al enviar, los pares salen de la sucursal origen y quedan en tránsito. Solo suman al destino cuando alguien de allá confirma la recepción.',
  nuevoEnvio: 'Nuevo envío',
  enviar: 'Enviar traspaso',
  historial: 'Historial',
  enTransito: '{n} en tránsito',
  vacio: 'Aún no hay traspasos.',
  vacioTexto: 'Los envíos que hagas con el formulario aparecerán aquí.',
  vacioFiltro: 'No hay traspasos con ese filtro.',
  vacioFiltroTexto: 'Elige "Todos" para ver el historial completo.',
  sinModelos: 'Sin existencia en esa sucursal',
  opcionModelo: '{sku} · {nombre}',
  opcionTalla: 'Talla {talla} ({pares} disp)',
  opcionEmpleado: '{nombre} ({rol})',
  cualquiera: 'Cualquiera de la sucursal',
  linea: '{modelo} · talla {talla} × {pares}',
  ruta: '{origen} → {destino}',
  para: ' · para {para}',
  envio: 'Envió: {nombre} ({usuario} · base: {base})',
  recepcion: 'Recibió: {nombre} ({usuario} · base: {base}) · {fecha}',
  cancelacion: 'Canceló: {nombre} ({usuario} · base: {base}) · {fecha}',
  nota: 'Nota: {nota}',
  recibir: 'Confirmar recepción en {destino}',
  cancelar: 'Cancelar envío',
  ayudaRecibir: 'La recepción la confirma alguien en {destino} (cambia “Trabajando en” si estás cubriendo).',
  confirmarCancelarTitulo: 'Cancelar envío',
  confirmarCancelar: '¿Cancelar este traspaso? Los pares regresan a {origen}.',
  confirmarCancelarAceptar: 'Cancelar envío',
  volver: 'Volver',
  exitoEnvio: 'Traspaso enviado',
  exitoRecepcion: 'Recepción confirmada',
  exitoCancelacion: 'Traspaso cancelado',
  ayudaOrigen: 'Los pares salen de tu sucursal de trabajo.',
  mTr05: mensaje('M-TR-05', { n: '{n}', sucursal: '{sucursal}' }),
});

/** Sustituye {clave} por su valor (mismo algoritmo que /js/traspasos/traspasos.js). */
export function rellenar(plantilla, datos) {
  return plantilla.replace(/\{(\w+)\}/g, (_, c) => String(datos[c] ?? ''));
}

/**
 * Datos que se incrustan en la página para /js/traspasos/traspasos.js.
 * @param {{ envio: object, historial: { traspasos, enTransito, filtros }, contexto: object }} args
 */
export function vistaTraspasos({ envio, historial, contexto }) {
  const esAdmin = contexto?.rol === 'admin';
  return {
    rol: contexto?.rol ?? null,
    esAdmin,
    sucursalTrabajo: contexto?.sucursalTrabajo ? { id: contexto.sucursalTrabajo.id, nombre: contexto.sucursalTrabajo.nombre } : null,
    origenInicial: envio.origenInicial,
    origenes: envio.origenes,
    destinos: envio.destinos,
    modelos: envio.modelos,
    traspasos: historial.traspasos,
    enTransito: historial.enTransito,
    filtros: historial.filtros,
    textos: { ...TEXTOS_K5 },
  };
}
