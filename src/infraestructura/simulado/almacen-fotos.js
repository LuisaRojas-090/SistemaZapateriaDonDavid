// AlmacenFotos en disco (RUTA_FOTOS). Se sirve en /fotos con express.static.
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

const EXTENSIONES = Object.freeze({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' });

/**
 * @param {{ rutaFotos: string, prefijoUrl?: string }} opciones
 * @returns {import('../../aplicacion/puertos/almacen-fotos.js').AlmacenFotos}
 */
export function crearAlmacenFotos({ rutaFotos, prefijoUrl = '/fotos' }) {
  const raiz = path.resolve(rutaFotos);
  return {
    async guardar({ sku, ranura, contenido, tipoMime }) {
      const extension = EXTENSIONES[tipoMime];
      if (!extension) throw new Error(`Tipo de imagen no admitido: ${tipoMime}`);
      const seguro = String(sku).toUpperCase().replace(/[^A-Z0-9-]/g, '');
      const nombre = `${seguro}-${Number(ranura)}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${extension}`;
      await fs.mkdir(raiz, { recursive: true });
      await fs.writeFile(path.join(raiz, nombre), contenido);
      return `${prefijoUrl}/${nombre}`;
    },
    async eliminar(url) {
      if (typeof url !== 'string' || !url.startsWith(`${prefijoUrl}/`)) return;
      const nombre = path.basename(url);
      const destino = path.join(raiz, nombre);
      if (path.dirname(destino) !== raiz) return;
      await fs.rm(destino, { force: true });
    },
  };
}
