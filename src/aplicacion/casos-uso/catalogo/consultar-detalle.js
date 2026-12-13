// P3 / GET /api/v1/catalogo/productos/:sku (api.md §4.2). Público. También lo usa 07 (P4).
import { anticipoSugerido } from '../../../dominio/reglas-negocio/apartados.js';
import { tallasDelModelo } from '../../../dominio/reglas-negocio/inventario.js';
import { normalizarSku } from '../../../dominio/entidades/producto.js';
import { ErrorNoEncontrado } from '../../../dominio/errores.js';
import { aProductoCatalogo, cargarDatosPublicos } from './_comun.js';

export const TEXTO_MODELO_NO_ENCONTRADO = 'Modelo no encontrado.';

/**
 * @param {import('../../puertos/index.js').Contenedor} contenedor
 * @param {object} _contexto
 * @param {{ sku: string }} datos
 * @returns {Promise<{ producto: object, anticipoSugerido: number }>}
 *   producto = ProductoCatalogo + `todasLasTallas` (6.14: las registradas y las de cualquier existencia).
 *   `producto.sucursales` = solo activas con al menos un par, con `tallas: { talla, pares }[]` (pares > 0).
 *   anticipoSugerido = 15 % de 1 par (6.1).
 * @throws {ErrorNoEncontrado} "Modelo no encontrado." si el SKU no existe (HTTP 404)
 */
export async function consultarDetalle(contenedor, _contexto, { sku } = {}) {
  const buscado = normalizarSku(sku ?? '');
  if (!buscado) throw new ErrorNoEncontrado(TEXTO_MODELO_NO_ENCONTRADO);
  const datos = await cargarDatosPublicos(contenedor);
  const producto = datos.productos.find((p) => p.sku === buscado);
  if (!producto) throw new ErrorNoEncontrado(TEXTO_MODELO_NO_ENCONTRADO);

  // Todas las existencias del modelo (también con 0 pares y de sucursales inactivas) solo para la lista de tallas.
  const todas = await contenedor.repos.existencias.listar({ sku: producto.sku });
  const conPares = todas.filter((e) => e.pares > 0);
  return {
    producto: {
      ...aProductoCatalogo(producto, conPares, datos.activas, datos.masVendidos),
      todasLasTallas: tallasDelModelo(producto, todas),
    },
    anticipoSugerido: anticipoSugerido(producto.precio, 1),
  };
}
