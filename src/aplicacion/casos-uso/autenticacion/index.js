// Casos de uso de autenticación (agente 04). Firma común: (contenedor, contexto, datos, opciones?).
export { iniciarSesion } from './iniciar-sesion.js';
export { cerrarSesion } from './cerrar-sesion.js';
export { obtenerSesion, completarContexto, pantallasDe } from './obtener-sesion.js';
export { registrarCliente } from './registrar-cliente.js';
export { cambiarContrasena } from './cambiar-contrasena.js';
export { generarContrasenaTemporal, crearContrasenaTemporal } from './generar-contrasena-temporal.js';
export { cambiarSucursalTrabajo } from './cambiar-sucursal-trabajo.js';
export { fijarCifrador, obtenerCifrador } from './_cifrador.js';
export { TEXTO_CAMBIO_OBLIGATORIO, RUTA_CAMBIAR_CONTRASENA } from './_comun.js';
