// App de prueba del Catálogo: módulos reales `dev` (ayudantes ui), `navegacion` (layouts), `autenticacion` y
// `catalogo` sobre la semilla en memoria (más la sucursal 4 "Cerrada", inactiva, de _infra de Autenticación).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { crearApp } from '../../../src/app.js';
import { crearContenedorDePrueba } from '../../unitarias/autenticacion/_infra.js';

const MODULOS = fileURLToPath(new URL('../../../src/presentacion/modulos/', import.meta.url));

function reexportar(dir, modulo, archivo) {
  fs.mkdirSync(path.join(dir, modulo), { recursive: true });
  const destino = pathToFileURL(path.join(MODULOS, modulo, archivo)).href;
  fs.writeFileSync(path.join(dir, modulo, archivo), `export { default } from '${destino}';\nexport * from '${destino}';\n`);
}

/** @returns {Promise<{ app, contenedor, reloj, limpiar: () => void }>} */
export async function crearAppDePrueba(opciones = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dd-modulos-cat-'));
  reexportar(dir, 'dev', 'rutas.js');
  reexportar(dir, 'navegacion', 'rutas.js');
  reexportar(dir, 'autenticacion', 'rutas.js');
  reexportar(dir, 'autenticacion', 'api.js');
  reexportar(dir, 'catalogo', 'rutas.js');
  reexportar(dir, 'catalogo', 'api.js');
  const { contenedor, entorno, reloj } = await crearContenedorDePrueba(opciones);
  const app = await crearApp({ contenedor, entorno }, { directorioModulos: dir });
  return { app, contenedor, reloj, limpiar: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

/** Cuántas veces aparece un patrón. */
export const contar = (texto, patron) => (texto.match(new RegExp(patron, 'g')) ?? []).length;

/** Fragmento HTML de la tarjeta de un SKU (del <article> al </article>). */
export function tarjetaDe(html, sku) {
  const inicio = html.indexOf(`data-dd-tarjeta-producto="" data-sku="${sku}"`);
  const desde = html.lastIndexOf('<article', inicio);
  return html.slice(desde, html.indexOf('</article>', inicio) + 10);
}
