/**
 * @module AlmacenFotos
 * Guarda las fotos de producto (6.17). La validación de tipo y tamaño la hace el caso de uso
 * con `validarFoto` del dominio; el almacén solo guarda y borra.
 *
 * @callback GuardarFoto
 * @param {{ sku: string, ranura: number, contenido: Uint8Array, tipoMime: 'image/jpeg'|'image/png'|'image/webp' }} foto
 * @returns {Promise<string>} URL pública (`/fotos/<archivo>`) para guardar en `producto.fotos[ranura]`
 *
 * @callback EliminarFoto
 * @param {string} url la que devolvió `guardar`; ignora URLs ajenas o inexistentes
 * @returns {Promise<void>}
 *
 * @typedef {Object} AlmacenFotos
 * @property {GuardarFoto} guardar
 * @property {EliminarFoto} eliminar
 */
export const METODOS = Object.freeze(['guardar', 'eliminar']);
