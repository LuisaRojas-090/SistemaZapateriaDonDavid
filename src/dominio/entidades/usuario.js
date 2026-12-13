import { booleano, congelarProfundo, digitos, fecha, id, texto } from './_comun.js';

export const ROLES = Object.freeze(['admin', 'encargado', 'vendedor', 'cliente']);
export const ROLES_PERSONAL = Object.freeze(['admin', 'encargado', 'vendedor']);
export const NOMBRES_ROL = Object.freeze({
  admin: 'Administrador',
  encargado: 'Encargado',
  vendedor: 'Vendedor',
  cliente: 'Cliente',
});

export function esPersonal(rol) {
  return ROLES_PERSONAL.includes(rol);
}

/** Solo encargado y vendedor tienen sucursal asignada. */
export function tieneSucursalAsignada(rol) {
  return rol === 'encargado' || rol === 'vendedor';
}

/**
 * @typedef {Object} Usuario
 * @property {number|string} id
 * @property {string} usuario único global, minúsculas
 * @property {string} nombre
 * @property {'admin'|'encargado'|'vendedor'|'cliente'} rol
 * @property {number|string|null} sucursalId solo encargado y vendedor
 * @property {string} telefono clientes, 10 dígitos o ''
 * @property {string} hashContrasena bcrypt (nunca se envía al navegador)
 * @property {boolean} contrasenaTemporal
 * @property {boolean} activo
 * @property {string|null} creadoEn ISO
 */

/** @returns {Readonly<Usuario>} */
export function normalizarUsuario(datos = {}) {
  const rol = ROLES.includes(datos.rol) ? datos.rol : 'cliente';
  return congelarProfundo({
    id: id(datos.id),
    usuario: texto(datos.usuario).toLowerCase(),
    nombre: texto(datos.nombre).replace(/\s+/g, ' '),
    rol,
    sucursalId: tieneSucursalAsignada(rol) ? id(datos.sucursalId) : null,
    telefono: digitos(datos.telefono),
    hashContrasena: texto(datos.hashContrasena),
    contrasenaTemporal: booleano(datos.contrasenaTemporal, false),
    activo: booleano(datos.activo, true),
    creadoEn: fecha(datos.creadoEn),
  });
}

/** Vista pública del usuario (sin hash), para respuestas de la API y las vistas. */
export function usuarioPublico(usuario) {
  if (!usuario) return null;
  const { hashContrasena, ...resto } = usuario;
  return resto;
}
