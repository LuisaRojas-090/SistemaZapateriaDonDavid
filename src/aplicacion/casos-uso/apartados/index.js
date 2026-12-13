// Casos de uso de Apartados (agente 07). Firma: (contenedor, contexto, datos, opciones?).
// opciones: { produccion } para el panel y { whatsappGeneral } para WhatsApp (vienen del entorno en la presentación).
export { revisarVencimientos, vencerPendientes } from './revisar-vencimientos.js';
export { solicitarApartado, consultarApartar, estadoCliente } from './solicitar-apartado.js';
export { marcarWhatsAppAbierto, listarMisApartados, listarApartados } from './consultas.js';
export {
  confirmarApartado,
  registrarAnticipo,
  entregarApartado,
  extenderPlazo,
  cancelarApartado,
  simularVencimiento,
} from './acciones.js';
export { aApartado, aClienteResumen, sucursalVisible, AUTOR_SISTEMA, MOTIVOS_APARTADO } from './_comun.js';
