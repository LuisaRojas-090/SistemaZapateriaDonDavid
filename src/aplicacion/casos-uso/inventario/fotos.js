// Fotos de producto (6.17): solo el administrador, ranuras 0–3, JPEG/PNG/WebP de hasta 2 MB (M-PR-09).
// api.md §4.3: PUT/DELETE /productos/:sku/fotos/:ranura → { fotos }.
import { normalizarSku, ranuraValida } from '../../../dominio/entidades/producto.js';
import { ErrorNoEncontrado, ErrorValidacion } from '../../../dominio/errores.js';
import { exigir } from '../../../dominio/permisos.js';
import { validarFoto } from '../../../dominio/reglas-negocio/inventario.js';
import { ejecutar } from '../../comun/unidad-de-trabajo.js';

/** Tipo real por la firma del archivo (no se confía en el tipo que declara el navegador). */
export function tipoPorFirma(contenido) {
  const b = contenido instanceof Uint8Array ? contenido : new Uint8Array(contenido ?? []);
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return 'image/png';
  const texto = (i, n) => String.fromCharCode(...b.slice(i, i + n));
  if (b.length >= 12 && texto(0, 4) === 'RIFF' && texto(8, 4) === 'WEBP') return 'image/webp';
  return null;
}

async function cargarProducto(contenedor, contexto, { sku, ranura }) {
  exigir(contexto?.rol, 'fotos.gestionar');
  if (!ranuraValida(ranura)) throw new ErrorNoEncontrado('M-GEN-09');
  const buscado = normalizarSku(sku ?? '');
  const producto = buscado ? await contenedor.repos.productos.obtener(buscado) : null;
  if (!producto) throw new ErrorNoEncontrado('M-GEN-09');
  return { producto, n: Number(ranura) };
}

/**
 * @param {{ sku, ranura, archivo: { contenido: Buffer|Uint8Array, tipoMime: string, tamano: number } | null }} datos
 * @returns {Promise<{ fotos: (string|null)[] }>}
 */
export async function subirFoto(contenedor, contexto, datos = {}) {
  const { producto, n } = await cargarProducto(contenedor, contexto, datos);
  const archivo = datos.archivo;
  const tipoReal = archivo ? tipoPorFirma(archivo.contenido) : null;
  const tamano = archivo?.tamano ?? archivo?.contenido?.length ?? 0;
  if (!archivo || !tipoReal || validarFoto({ tipoMime: tipoReal, tamano })) {
    throw new ErrorValidacion({ foto: 'La imagen debe ser JPEG, PNG o WebP de hasta 2 MB.' }, 'M-PR-09');
  }
  const url = await contenedor.almacenFotos.guardar({ sku: producto.sku, ranura: n, contenido: archivo.contenido, tipoMime: tipoReal });
  const anterior = producto.fotos[n];
  let actualizado;
  try {
    actualizado = await ejecutar(contenedor, async (repos) => {
      const actual = await repos.productos.obtener(producto.sku);
      const fotos = [...actual.fotos];
      fotos[n] = url;
      return repos.productos.actualizar(producto.sku, { fotos, actualizadoEn: contenedor.reloj.ahora().toISOString() });
    });
  } catch (error) {
    await contenedor.almacenFotos.eliminar(url);
    throw error;
  }
  if (anterior && anterior !== url) await contenedor.almacenFotos.eliminar(anterior);
  return { fotos: [...actualizado.fotos] };
}

/** @returns {Promise<{ fotos: (string|null)[] }>} */
export async function quitarFoto(contenedor, contexto, datos = {}) {
  const { producto, n } = await cargarProducto(contenedor, contexto, datos);
  const anterior = producto.fotos[n];
  const actualizado = await ejecutar(contenedor, async (repos) => {
    const actual = await repos.productos.obtener(producto.sku);
    const fotos = [...actual.fotos];
    fotos[n] = null;
    return repos.productos.actualizar(producto.sku, { fotos, actualizadoEn: contenedor.reloj.ahora().toISOString() });
  });
  if (anterior) await contenedor.almacenFotos.eliminar(anterior);
  return { fotos: [...actualizado.fotos] };
}
