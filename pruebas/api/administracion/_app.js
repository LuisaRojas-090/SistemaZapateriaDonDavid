// App de prueba de Administración: módulos reales `dev`, `navegacion`, `autenticacion`, `catalogo`, `inventario`,
// `apartados` y `administracion` sobre la semilla en memoria (más "cliente1", "inactivo" y la sucursal 4 "Cerrada").
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import request from 'supertest';
import { crearApp } from '../../../src/app.js';
import { crearContenedorDePrueba, CONTRASENA } from '../../unitarias/autenticacion/_infra.js';

const MODULOS = fileURLToPath(new URL('../../../src/presentacion/modulos/', import.meta.url));

function reexportar(dir, modulo, archivo) {
  fs.mkdirSync(path.join(dir, modulo), { recursive: true });
  const destino = pathToFileURL(path.join(MODULOS, modulo, archivo)).href;
  fs.writeFileSync(path.join(dir, modulo, archivo), `export { default } from '${destino}';\nexport * from '${destino}';\n`);
}

export async function crearAppDePrueba() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dd-modulos-adm-'));
  for (const m of ['dev', 'navegacion', 'autenticacion', 'catalogo', 'inventario', 'apartados', 'administracion']) reexportar(dir, m, 'rutas.js');
  for (const m of ['autenticacion', 'catalogo', 'inventario', 'apartados', 'administracion']) reexportar(dir, m, 'api.js');
  const { contenedor, entorno, reloj } = await crearContenedorDePrueba();
  const app = await crearApp({ contenedor, entorno: { ...entorno, produccion: false } }, { directorioModulos: dir });
  return { app, contenedor, reloj, limpiar: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

/** Agente con sesión iniciada (formulario de P6). */
export async function entrar(app, usuario, contrasena = CONTRASENA) {
  const agente = request.agent(app);
  await agente.post('/iniciar-sesion').type('form').send({ usuario, contrasena });
  return agente;
}

export { datosDe } from '../apartados/_app.js';
export { CONTRASENA };
