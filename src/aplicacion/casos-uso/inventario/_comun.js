// Piezas comunes del Inventario multisucursal (agente 08).
// ProductoInventario (api.md §3) = Producto (§5) + existencias: ExistenciaSucursal[] de las sucursales visibles
// (incluidas inactivas con su insignia; tallas con 0 pares incluidas).
import { exigir } from '../../../dominio/permisos.js';
import { ErrorSinPermiso } from '../../../dominio/errores.js';
import { registrarMovimiento } from '../../comun/bitacora.js';

const mismo = (a, b) => a !== null && a !== undefined && b !== null && b !== undefined && String(a) === String(b);

/** ¿La sucursal está entre las visibles del contexto? (`null` = todas, admin). */
export function esVisible(contexto, sucursalId) {
  if (contexto?.sucursalIdsVisibles === null) return true;
  return (contexto?.sucursalIdsVisibles ?? []).some((id) => mismo(id, sucursalId));
}

/**
 * Sucursales que el usuario puede manejar en F5 (4.2, 6.14): activas; admin todas, encargado solo su sucursal
 * de trabajo. El orden es el del repositorio (principal primero).
 */
export function sucursalesManejables(contexto, sucursales) {
  if (contexto?.rol === 'admin') return sucursales.filter((s) => s.activa);
  if (contexto?.rol === 'encargado') return sucursales.filter((s) => s.activa && mismo(s.id, contexto.sucursalTrabajo?.id));
  return [];
}

/** Permiso general del módulo (vendedor y cliente → 403). */
export function exigirInventario(contexto) {
  exigir(contexto?.rol, 'productos.gestionar', { sucursalTrabajoId: contexto?.sucursalTrabajo?.id });
}

/**
 * Cada sucursal pedida debe ser manejable. Un encargado que manipula la petición para tocar otra sucursal recibe
 * 403 `sin_permiso` (no 400); el admin con una sucursal inactiva o inexistente lo resuelve la validación de F5.
 */
export function exigirSucursales(contexto, ids, sucursales) {
  for (const id of ids ?? []) {
    exigir(contexto.rol, 'productos.gestionar', { sucursalId: id, sucursalTrabajoId: contexto.sucursalTrabajo?.id });
    if (contexto.rol !== 'admin' && !sucursales.some((s) => mismo(s.id, id) && s.activa)) {
      throw new ErrorSinPermiso('M-PERM-01', { rol: contexto.rol, sucursalId: id });
    }
  }
}

/** ExistenciaSucursal[] del modelo en las sucursales visibles con al menos un par. */
export function existenciasVisibles(existenciasDelModelo, sucursales, contexto) {
  const bloques = [];
  for (const s of sucursales) {
    if (!esVisible(contexto, s.id)) continue;
    const filas = existenciasDelModelo.filter((e) => mismo(e.sucursalId, s.id)).sort((a, b) => a.talla - b.talla);
    const pares = filas.reduce((suma, e) => suma + e.pares, 0);
    if (pares <= 0) continue;
    bloques.push({ sucursalId: s.id, nombre: s.nombre, activa: s.activa, pares, tallas: filas.map((e) => ({ talla: e.talla, pares: e.pares })) });
  }
  return bloques;
}

/** Producto (§5) → ProductoInventario. */
export function aProductoInventario(producto, existenciasDelModelo, sucursales, contexto) {
  return {
    ...producto,
    tallas: [...producto.tallas],
    fotos: [...producto.fotos],
    existencias: existenciasVisibles(existenciasDelModelo, sucursales, contexto),
  };
}

/** Lee el producto con sus existencias y lo representa. */
export async function representarProducto(repos, contexto, sku) {
  const [producto, existencias, sucursales] = await Promise.all([
    repos.productos.obtener(sku),
    repos.existencias.listar({ sku }),
    repos.sucursales.listar(),
  ]);
  return aProductoInventario(producto, existencias, sucursales, contexto);
}

/** Un movimiento por diferencia (talla y sucursal), regla 6.14 / 6.21. */
export async function registrarDiferencias(repos, contexto, producto, diferencias, fecha) {
  for (const d of diferencias) {
    await registrarMovimiento(repos, contexto.usuario, {
      tipo: d.tipo,
      sucursalId: d.sucursalId,
      sku: producto.sku,
      nombreProducto: producto.nombre,
      talla: d.talla,
      pares: Math.abs(d.diferencia),
      motivo: d.motivo,
      fecha,
    });
  }
}

/** Datos generales de F5 (lo que se guarda en el Producto). */
export const CAMPOS_GENERALES = Object.freeze(['nombre', 'marca', 'categoria', 'genero', 'material', 'precio', 'descripcion']);

export function datosGenerales(valores) {
  return Object.fromEntries(CAMPOS_GENERALES.map((c) => [c, valores[c]]));
}
