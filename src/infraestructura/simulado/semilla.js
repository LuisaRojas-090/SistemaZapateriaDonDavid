// Construye el estado inicial del modo simulado a partir de docs/datos-semilla.json.
// Las cuentas semilla usan CONTRASENA_SEMILLA (cifrada con bcrypt) y quedan como temporales.
import { normalizarExistencia } from '../../dominio/entidades/existencia.js';
import { normalizarProducto } from '../../dominio/entidades/producto.js';
import { normalizarSucursal } from '../../dominio/entidades/sucursal.js';
import { normalizarUsuario } from '../../dominio/entidades/usuario.js';
import { estadoVacio } from './almacen.js';

/**
 * @param {object} semilla contenido de datos-semilla.json
 * @param {{ hashContrasena: string, ahora?: Date }} opciones hash bcrypt ya calculado
 */
export function estadoDesdeSemilla(semilla, { hashContrasena, ahora = new Date() }) {
  const estado = estadoVacio();
  const fecha = ahora.toISOString();

  estado.sucursales = semilla.sucursales.map((s, i) =>
    normalizarSucursal({ ...s, id: i + 1, creadaEn: fecha }),
  );
  estado.secuencias.sucursales = estado.sucursales.length;
  const idDeSucursal = (nombre) => estado.sucursales.find((s) => s.nombre === nombre)?.id ?? null;

  estado.usuarios = semilla.usuarios.map((u, i) =>
    normalizarUsuario({
      id: i + 1,
      usuario: u.usuario,
      nombre: u.nombre,
      rol: u.rol,
      sucursalId: u.sucursal ? idDeSucursal(u.sucursal) : null,
      hashContrasena,
      contrasenaTemporal: true,
      activo: true,
      creadoEn: fecha,
    }),
  );
  estado.secuencias.usuarios = estado.usuarios.length;

  for (const p of semilla.productos) {
    estado.productos.push(
      normalizarProducto({
        sku: p.sku,
        nombre: p.nombre,
        marca: p.marca,
        categoria: p.categoria,
        genero: p.genero,
        material: p.material,
        precio: p.precio,
        descripcion: p.descripcion,
        tallas: p.tallas,
        fotos: [],
        masVendidoSemilla: p.masVendido,
        creadoEn: fecha,
        actualizadoEn: fecha,
      }),
    );
    for (const [nombreSucursal, tallas] of Object.entries(p.existencias ?? {})) {
      const sucursalId = idDeSucursal(nombreSucursal);
      if (sucursalId === null) throw new Error(`La semilla menciona una sucursal inexistente: ${nombreSucursal}`);
      for (const [talla, pares] of Object.entries(tallas)) {
        estado.existencias.push(normalizarExistencia({ sku: p.sku, sucursalId, talla: Number(talla), pares }));
      }
    }
  }
  return estado;
}
