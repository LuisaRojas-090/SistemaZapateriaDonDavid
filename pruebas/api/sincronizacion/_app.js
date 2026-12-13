// App de prueba de Sincronización: módulos reales `dev`, `navegacion`, `autenticacion`, `punto-de-venta`,
// `apartados`, `catalogo` y `sincronizacion` sobre la semilla en memoria (más "cliente1", de _infra de Autenticación).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { crearApp } from '../../../src/app.js';
import { crearContenedorDePrueba, CONTRASENA } from '../../unitarias/autenticacion/_infra.js';

const MODULOS = fileURLToPath(new URL('../../../src/presentacion/modulos/', import.meta.url));

function reexportar(dir, modulo, archivo) {
  if (!fs.existsSync(path.join(MODULOS, modulo, archivo))) return;
  fs.mkdirSync(path.join(dir, modulo), { recursive: true });
  const destino = pathToFileURL(path.join(MODULOS, modulo, archivo)).href;
  fs.writeFileSync(path.join(dir, modulo, archivo), `export { default } from '${destino}';\nexport * from '${destino}';\n`);
}

/** @returns {Promise<{ app, contenedor, reloj, limpiar: () => void }>} */
export async function crearAppDePrueba(opciones = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dd-modulos-sinc-'));
  reexportar(dir, 'dev', 'rutas.js');
  reexportar(dir, 'navegacion', 'rutas.js');
  reexportar(dir, 'autenticacion', 'rutas.js');
  reexportar(dir, 'autenticacion', 'api.js');
  reexportar(dir, 'catalogo', 'rutas.js');
  reexportar(dir, 'punto-de-venta', 'rutas.js');
  reexportar(dir, 'punto-de-venta', 'api.js');
  reexportar(dir, 'apartados', 'rutas.js');
  reexportar(dir, 'apartados', 'api.js');
  reexportar(dir, 'sincronizacion', 'rutas.js');
  reexportar(dir, 'sincronizacion', 'api.js');
  const { contenedor, entorno, reloj } = await crearContenedorDePrueba(opciones);
  const app = await crearApp({ contenedor, entorno: { ...entorno, produccion: false } }, { directorioModulos: dir });
  return { app, contenedor, reloj, limpiar: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

export const entrar = (agente, usuario, contrasena = CONTRASENA) =>
  agente.post('/iniciar-sesion').type('form').send({ usuario, contrasena });
