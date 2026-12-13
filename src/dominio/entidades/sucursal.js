import { booleano, congelarProfundo, digitos, fecha, id, texto } from './_comun.js';

/**
 * @typedef {Object} Sucursal
 * @property {number|string} id
 * @property {string} nombre único sin distinguir mayúsculas
 * @property {boolean} principal solo una
 * @property {boolean} activa
 * @property {string} whatsapp 10 dígitos o ''
 * @property {string|null} creadaEn ISO
 */

/** @returns {Readonly<Sucursal>} */
export function normalizarSucursal(datos = {}) {
  return congelarProfundo({
    id: id(datos.id),
    nombre: texto(datos.nombre).replace(/\s+/g, ' '),
    principal: booleano(datos.principal, false),
    activa: booleano(datos.activa, true),
    whatsapp: digitos(datos.whatsapp),
    creadaEn: fecha(datos.creadaEn),
  });
}

/** Clave de comparación del nombre (unicidad sin distinguir mayúsculas). */
export function claveNombreSucursal(nombre) {
  return texto(nombre).replace(/\s+/g, ' ').toLocaleLowerCase('es-MX');
}
