// App de prueba del Inventario: módulos reales `dev`, `navegacion`, `autenticacion`, `catalogo` e `inventario`
// sobre la semilla en memoria. Las fotos van a una carpeta temporal (se borra al terminar).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import request from 'supertest';
import { crearApp } from '../../../src/app.js';
import { crearAlmacenFotos } from '../../../src/infraestructura/simulado/almacen-fotos.js';
import { crearContenedorDePrueba, CONTRASENA } from '../../unitarias/autenticacion/_infra.js';

const MODULOS = fileURLToPath(new URL('../../../src/presentacion/modulos/', import.meta.url));

function reexportar(dir, modulo, archivo) {
  fs.mkdirSync(path.join(dir, modulo), { recursive: true });
  const destino = pathToFileURL(path.join(MODULOS, modulo, archivo)).href;
  fs.writeFileSync(path.join(dir, modulo, archivo), `export { default } from '${destino}';\nexport * from '${destino}';\n`);
}

export async function crearAppDePrueba() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dd-modulos-inv-'));
  const fotos = fs.mkdtempSync(path.join(os.tmpdir(), 'dd-fotos-inv-'));
  for (const m of ['dev', 'navegacion', 'autenticacion', 'catalogo', 'inventario']) reexportar(dir, m, 'rutas.js');
  for (const m of ['autenticacion', 'catalogo', 'inventario']) reexportar(dir, m, 'api.js');
  const base = await crearContenedorDePrueba();
  const contenedor = { ...base.contenedor, almacenFotos: crearAlmacenFotos({ rutaFotos: fotos }) };
  const app = await crearApp({ contenedor, entorno: { ...base.entorno, rutaFotos: fotos, produccion: false } }, { directorioModulos: dir });
  return {
    app,
    contenedor,
    limpiar: () => {
      fs.rmSync(dir, { recursive: true, force: true });
      fs.rmSync(fotos, { recursive: true, force: true });
    },
  };
}

/** Agente con sesión iniciada. */
export async function entrar(app, usuario, contrasena = CONTRASENA) {
  const agente = request.agent(app);
  await agente.post('/iniciar-sesion').type('form').send({ usuario, contrasena });
  return agente;
}

export { datosDe } from '../apartados/_app.js';
