import { normalizarProducto, normalizarSku } from '../../../dominio/entidades/producto.js';
import { ErrorConflicto, ErrorNoEncontrado } from '../../../dominio/errores.js';
import { reemplazar } from './_util.js';

/** @returns {import('../../../aplicacion/puertos/repositorio-productos.js').RepositorioProductos} */
export function crearRepositorioProductos(almacen) {
  return {
    async listar({ skus } = {}) {
      const buscados = skus?.map(normalizarSku);
      return almacen.leer((e) =>
        e.productos.filter((p) => !buscados || buscados.includes(p.sku)).sort((a, b) => a.sku.localeCompare(b.sku)),
      );
    },
    async obtener(sku) {
      return almacen.leer((e) => e.productos.find((p) => p.sku === normalizarSku(sku)) ?? null);
    },
    async crear(datos) {
      return almacen.escribir((e) => {
        const producto = normalizarProducto(datos);
        if (e.productos.some((p) => p.sku === producto.sku)) {
          throw new ErrorConflicto('M-PR-11', { sku: producto.sku }, { sku: `El SKU ${producto.sku} ya existe.` });
        }
        e.productos.push(producto);
        return producto;
      });
    },
    async actualizar(sku, cambios) {
      return almacen.escribir((e) => {
        const i = e.productos.findIndex((p) => p.sku === normalizarSku(sku));
        if (i === -1) throw new ErrorNoEncontrado('M-GEN-09');
        return reemplazar(e.productos, i, normalizarProducto({ ...e.productos[i], ...cambios, sku: e.productos[i].sku }));
      });
    },
  };
}
