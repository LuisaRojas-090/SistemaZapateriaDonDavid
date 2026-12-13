// App de prueba de Apartados: módulos reales `dev`, `navegacion`, `autenticacion`, `catalogo` y `apartados`
// sobre la semilla en memoria (más "cliente1" y la sucursal 4 "Cerrada", inactiva, de _infra de Autenticación).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { crearApp } from '../../../src/app.js';
import { crearContenedorDePrueba, CONTRASENA } from '../../unitarias/autenticacion/_infra.js';

const MODULOS = fileURLToPath(new URL('../../../src/presentacion/modulos/', import.meta.url));

function reexportar(dir, modulo, archivo) {
  fs.mkdirSync(path.join(dir, modulo), { recursive: true });
  const destino = pathToFileURL(path.join(MODULOS, modulo, archivo)).href;
  fs.writeFileSync(path.join(dir, modulo, archivo), `export { default } from '${destino}';\nexport * from '${destino}';\n`);
}

/**
 * @param {{ produccion?: boolean, whatsappGeneral?: string }} [opciones]
 * @returns {Promise<{ app, contenedor, reloj, limpiar: () => void }>}
 */
export async function crearAppDePrueba(opciones = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dd-modulos-ap-'));
  reexportar(dir, 'dev', 'rutas.js');
  reexportar(dir, 'navegacion', 'rutas.js');
  reexportar(dir, 'autenticacion', 'rutas.js');
  reexportar(dir, 'autenticacion', 'api.js');
  reexportar(dir, 'catalogo', 'rutas.js');
  reexportar(dir, 'catalogo', 'api.js');
  reexportar(dir, 'apartados', 'rutas.js');
  reexportar(dir, 'apartados', 'api.js');
  const { contenedor, entorno, reloj } = await crearContenedorDePrueba(opciones);
  const entornoApp = { ...entorno, produccion: Boolean(opciones.produccion), whatsappGeneral: opciones.whatsappGeneral ?? '' };
  const app = await crearApp({ contenedor, entorno: entornoApp }, { directorioModulos: dir });
  return { app, contenedor, reloj, limpiar: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

export const entrar = (agente, usuario, contrasena = CONTRASENA) =>
  agente.post('/iniciar-sesion').type('form').send({ usuario, contrasena });

/** Cuántas veces aparece un patrón. */
export const contar = (texto, patron) => (texto.match(new RegExp(patron, 'g')) ?? []).length;

/** Lee el JSON de `data-json` de un nodo por id. */
export function datosDe(html, id) {
  const m = html.match(new RegExp(`id="${id}" data-json="([^"]*)"`));
  if (!m) return undefined;
  const texto = m[1].replace(/&#34;/g, '"').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  return JSON.parse(texto);
}
