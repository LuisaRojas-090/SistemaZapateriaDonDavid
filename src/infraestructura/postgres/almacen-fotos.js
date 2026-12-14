// AlmacenFotos del modo PostgreSQL (dueño: backend/05). Puerto: src/aplicacion/puertos/almacen-fotos.js.
// Contrato: pruebas/contratos/suites/sesiones-fotos.js. Detalle: docs/contratos/postgres.md §14.2.
//
// - Archivos en RUTA_FOTOS (servida en /fotos por express.static). Nombre `<SKU>-<ranura>-<ms>-<azar>.<ext>`,
//   el que exige el contrato (`/fotos/DD-1110-0-….jpg`); un nombre nuevo por subida evita que el navegador
//   muestre la foto vieja de la caché y que dos subidas a la misma ranura se pisen.
// - Escritura atómica: archivo temporal `.<nombre>.tmp` en la misma carpeta y `rename` (nunca queda una foto a medias).
// - Defensa en profundidad: además de la validación del caso de uso (`tipoPorFirma` + `validarFoto`), aquí se
//   revisa el TIPO REAL por los primeros bytes (JPEG, PNG o WebP; no por la extensión ni por el tipo declarado)
//   y el tamaño máximo de 2 MB → ErrorValidacion M-PR-09.
// - La ruta se REGISTRA en `fotos_producto` con `productos.actualizar({ fotos })`, dentro de la unidad de trabajo
//   del caso de uso (la foto y el producto se confirman o revierten juntos). `eliminar` borra además cualquier
//   fila que aún apunte a ese archivo, para que nunca quede una referencia a una foto borrada.
// - `eliminar` ignora URLs ajenas, rutas fuera de RUTA_FOTOS y archivos inexistentes.
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { ErrorValidacion } from '../../dominio/errores.js';
import { mensaje } from '../../dominio/mensajes.js';
import { validarFoto } from '../../dominio/reglas-negocio/inventario.js';
import { consultar } from './repositorios/_comun.js';

const EXTENSIONES = Object.freeze({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' });
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** Tipo real por la firma del archivo, o null. */
export function tipoPorFirma(contenido) {
  const b = contenido instanceof Uint8Array ? contenido : new Uint8Array(contenido ?? []);
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 8 && PNG.every((x, i) => b[i] === x)) return 'image/png';
  const ascii = (i, n) => String.fromCharCode(...b.subarray(i, i + n));
  if (b.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') return 'image/webp';
  return null;
}

const fotoInvalida = () => new ErrorValidacion({ foto: mensaje('M-PR-09') }, 'M-PR-09');

/**
 * @param {{ ejecutor: import('pg').Pool, rutaFotos: string, prefijoUrl?: string }} opciones
 * @returns {import('../../aplicacion/puertos/almacen-fotos.js').AlmacenFotos}
 */
export function crearAlmacenFotos({ ejecutor, rutaFotos, prefijoUrl = '/fotos' }) {
  const raiz = path.resolve(rutaFotos);

  /** URL propia → ruta absoluta dentro de RUTA_FOTOS, o null si es ajena o intenta salir de la carpeta. */
  const destinoDe = (url) => {
    if (typeof url !== 'string' || !url.startsWith(`${prefijoUrl}/`)) return null;
    const nombre = url.slice(prefijoUrl.length + 1);
    if (!/^[A-Z0-9-]+-[0-3]-\d+-[0-9a-f]+\.(jpg|png|webp)$/.test(nombre)) return null;
    const destino = path.join(raiz, nombre);
    return path.dirname(destino) === raiz ? destino : null;
  };

  return {
    async guardar({ sku, ranura, contenido, tipoMime }) {
      const bytes = contenido instanceof Uint8Array ? contenido : new Uint8Array(contenido ?? []);
      const tipoReal = tipoPorFirma(bytes);
      if (!tipoReal || tipoReal !== tipoMime || validarFoto({ tipoMime: tipoReal, tamano: bytes.length })) throw fotoInvalida();
      const n = Number(ranura);
      if (!Number.isInteger(n) || n < 0 || n > 3) throw fotoInvalida();
      const seguro = String(sku ?? '').toUpperCase().replace(/[^A-Z0-9-]/g, '');
      if (!seguro) throw fotoInvalida();
      const nombre = `${seguro}-${n}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${EXTENSIONES[tipoReal]}`;
      const final = path.join(raiz, nombre);
      const temporal = path.join(raiz, `.${nombre}.tmp`);
      await fs.mkdir(raiz, { recursive: true });
      try {
        await fs.writeFile(temporal, bytes, { flag: 'wx' });
        await fs.rename(temporal, final);
      } catch (error) {
        await fs.rm(temporal, { force: true });
        throw error;
      }
      return `${prefijoUrl}/${nombre}`;
    },

    async eliminar(url) {
      const destino = destinoDe(url);
      if (!destino) return;
      await consultar(ejecutor, 'DELETE FROM fotos_producto WHERE ruta = $1', [url]);
      await fs.rm(destino, { force: true });
    },
  };
}
