// Puerto del cifrador de contraseñas. La capa de aplicación no importa paquetes (§3.3), así que
// bcrypt (src/seguridad/contrasenas.js) se registra desde la presentación al crear el middleware
// de sesión, o se pasa explícitamente en `opciones.cifrador` (pruebas).
//
// @typedef {{ cifrar: (texto: string) => Promise<string>, comparar: (texto: string, hash: string|null) => Promise<boolean> }} Cifrador

let registrado = null;

/** Registra el cifrador de la aplicación (lo hace crearMiddlewareSesion). */
export function fijarCifrador(cifrador) {
  registrado = cifrador ?? null;
}

/** @returns {Cifrador} */
export function obtenerCifrador(opciones = {}) {
  const cifrador = opciones.cifrador ?? registrado;
  if (!cifrador) {
    throw new Error('No hay cifrador de contraseñas: monta crearMiddlewareSesion o pasa opciones.cifrador.');
  }
  return cifrador;
}
