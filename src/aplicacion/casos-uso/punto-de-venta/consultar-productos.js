// K3 · GET /api/v1/punto-de-venta/productos (api.md §4.5): productos con existencia en la sucursal de la venta.
import { exigir } from '../../../dominio/permisos.js';
import { mismo, resolverSucursal, sucursalesParaVender } from './_comun.js';

const porNombre = (a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' });

/**
 * ProductoPuntoDeVenta[] de una sucursal: `{ sku, nombre, marca, categoria, genero, precio, fotos, tallas }`,
 * con `tallas` = `{ talla, pares }[]` de esa sucursal, solo las que tienen pares (> 0).
 *
 * - Admin: cualquier sucursal activa (sin pedirla, la principal).
 * - Encargado y vendedor: solo su sucursal de trabajo; pedir otra → 403.
 *
 * @param {object} contenedor
 * @param {object} contexto req.contexto
 * @param {number|string} [sucursalId]
 * @returns {Promise<{ sucursal: object, productos: object[], marcas: string[], sucursales: object[] }>}
 *   `sucursales` = las que el usuario puede elegir en el selector (admin: activas; los demás: la suya).
 */
export async function consultarProductosParaVenta(contenedor, contexto, sucursalId) {
  exigir(contexto?.rol, 'ventas.crear');
  const { repos } = contenedor;
  const todas = await repos.sucursales.listar();
  const sucursal = resolverSucursal(contexto, todas, sucursalId);
  const [productos, existencias] = await Promise.all([
    repos.productos.listar(),
    repos.existencias.listar({ sucursalId: sucursal.id, conPares: true }),
  ]);

  const tallasPorSku = new Map();
  for (const e of existencias) {
    if (!mismo(e.sucursalId, sucursal.id) || e.pares <= 0) continue;
    if (!tallasPorSku.has(e.sku)) tallasPorSku.set(e.sku, []);
    tallasPorSku.get(e.sku).push({ talla: e.talla, pares: e.pares });
  }

  const lista = productos
    .filter((p) => tallasPorSku.has(p.sku))
    .map((p) => ({
      sku: p.sku,
      nombre: p.nombre,
      marca: p.marca,
      categoria: p.categoria,
      genero: p.genero,
      precio: p.precio,
      fotos: [...p.fotos],
      tallas: tallasPorSku.get(p.sku).sort((a, b) => a.talla - b.talla),
    }))
    .sort((a, b) => a.sku.localeCompare(b.sku, 'es', { numeric: true }));

  return {
    sucursal,
    productos: lista,
    marcas: [...new Set(lista.map((p) => p.marca).filter(Boolean))].sort(porNombre),
    sucursales: sucursalesParaVender(contexto, todas),
  };
}
