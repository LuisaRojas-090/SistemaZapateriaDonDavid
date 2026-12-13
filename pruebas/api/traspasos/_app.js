// App de prueba de Traspasos y Movimientos (agente 11): módulos reales `dev`, `navegacion`, `autenticacion`,
// `administracion` (GET /empleados?sucursal para F9), `punto-de-venta`, `traspasos` y `movimientos` sobre la semilla en memoria
// (más "cliente1" y la sucursal 4 "Cerrada", inactiva, de _infra de Autenticación).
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

/** @returns {Promise<{ app, contenedor, reloj, limpiar: () => void }>} */
export async function crearAppDePrueba(opciones = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dd-modulos-tr-'));
  reexportar(dir, 'dev', 'rutas.js');
  reexportar(dir, 'navegacion', 'rutas.js');
  reexportar(dir, 'autenticacion', 'rutas.js');
  reexportar(dir, 'autenticacion', 'api.js');
  reexportar(dir, 'administracion', 'api.js');
  reexportar(dir, 'punto-de-venta', 'api.js');
  reexportar(dir, 'traspasos', 'rutas.js');
  reexportar(dir, 'traspasos', 'api.js');
  reexportar(dir, 'movimientos', 'rutas.js');
  reexportar(dir, 'movimientos', 'api.js');
  const { contenedor, entorno, reloj } = await crearContenedorDePrueba(opciones);
  const app = await crearApp({ contenedor, entorno: { ...entorno, produccion: false } }, { directorioModulos: dir });
  return { app, contenedor, reloj, limpiar: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

export const entrar = (agente, usuario, contrasena = CONTRASENA) =>
  agente.post('/iniciar-sesion').type('form').send({ usuario, contrasena });

/** Lee el JSON de `data-json` de un nodo por id. */
export function datosDe(html, id) {
  const m = html.match(new RegExp(`id="${id}" data-json="([^"]*)"`));
  if (!m) return undefined;
  const texto = m[1].replace(/&#34;/g, '"').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  return JSON.parse(texto);
}
