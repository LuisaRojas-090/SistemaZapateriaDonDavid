import { booleano, congelarProfundo, dinero, entero, fecha, lista, texto } from './_comun.js';

export const RANURAS_FOTO = 4;
export const NOMBRES_RANURA = Object.freeze(['Principal', 'Vista 2', 'Vista 3', 'Vista 4']);

export function normalizarSku(sku) {
  return texto(sku).toUpperCase();
}

/** Lista ordenada y sin repetir de tallas enteras. */
export function normalizarTallas(tallas) {
  const unicas = new Set(
    lista(tallas)
      .map((t) => Number(t))
      .filter((t) => Number.isInteger(t)),
  );
  return [...unicas].sort((a, b) => a - b);
}

/**
 * @typedef {Object} Producto
 * @property {string} sku clave, mayúsculas
 * @property {string} nombre
 * @property {string} marca
 * @property {string} categoria
 * @property {string} genero
 * @property {string} material
 * @property {number} precio pesos con 2 decimales
 * @property {string} descripcion
 * @property {number[]} tallas todas las registradas en cualquier sucursal
 * @property {(string|null)[]} fotos 4 ranuras: 0 principal, 1–3 vistas (URL o null)
 * @property {boolean} masVendidoSemilla
 * @property {string|null} creadoEn
 * @property {string|null} actualizadoEn
 */

/** @returns {Readonly<Producto>} */
export function normalizarProducto(datos = {}) {
  const fotos = lista(datos.fotos);
  return congelarProfundo({
    sku: normalizarSku(datos.sku),
    nombre: texto(datos.nombre).replace(/\s+/g, ' '),
    marca: texto(datos.marca).replace(/\s+/g, ' '),
    categoria: texto(datos.categoria),
    genero: texto(datos.genero),
    material: texto(datos.material).replace(/\s+/g, ' '),
    precio: dinero(datos.precio),
    descripcion: texto(datos.descripcion),
    tallas: normalizarTallas(datos.tallas),
    fotos: Array.from({ length: RANURAS_FOTO }, (_, i) => (fotos[i] ? texto(fotos[i]) : null)),
    masVendidoSemilla: booleano(datos.masVendidoSemilla, false),
    creadoEn: fecha(datos.creadoEn),
    actualizadoEn: fecha(datos.actualizadoEn),
  });
}

export function ranuraValida(ranura) {
  const n = entero(ranura, -1);
  return n >= 0 && n < RANURAS_FOTO && String(n) === String(ranura).trim();
}
