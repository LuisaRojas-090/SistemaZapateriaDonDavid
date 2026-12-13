// Persistencia del modo simulado: datos/simulado.json se crea desde la semilla, se guarda con
// escritura atómica, sobrevive a un reinicio y npm run datos:reiniciar lo restaura.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcrypt';
import { crearInfraestructura } from '../../../src/infraestructura/simulado/index.js';
import { escribirAtomico } from '../../../src/infraestructura/simulado/almacen.js';

const RAIZ = fileURLToPath(new URL('../../..', import.meta.url));
const rutaSemilla = path.join(RAIZ, 'docs', 'datos-semilla.json');
const temporal = () => fs.mkdtempSync(path.join(os.tmpdir(), 'dd-simulado-'));

test('crea datos/simulado.json desde la semilla con contraseñas cifradas y temporales', async () => {
  const dir = temporal();
  const rutaDatos = path.join(dir, 'datos', 'simulado.json');
  const infra = await crearInfraestructura({ rutaDatos, rutaSemilla, rutaFotos: dir, contrasenaSemilla: 'Secreta123', costoBcrypt: 4 });
  assert.ok(fs.existsSync(rutaDatos));
  const guardado = JSON.parse(fs.readFileSync(rutaDatos, 'utf8'));
  assert.equal(guardado.sucursales.length, 3);
  assert.equal(guardado.usuarios.length, 3);
  assert.equal(guardado.productos.length, 9);
  assert.ok(guardado.usuarios.every((u) => u.contrasenaTemporal && bcrypt.compareSync('Secreta123', u.hashContrasena)));
  assert.equal(infra.almacenSesiones, null);
  assert.equal(infra.modo, 'simulado');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('sin CONTRASENA_SEMILLA no se crea la semilla (mensaje claro)', async () => {
  const dir = temporal();
  await assert.rejects(
    crearInfraestructura({ rutaDatos: path.join(dir, 's.json'), rutaSemilla, rutaFotos: dir, contrasenaSemilla: '' }),
    /CONTRASENA_SEMILLA/,
  );
  fs.rmSync(dir, { recursive: true, force: true });
});

test('los cambios se guardan en el archivo y se recuperan al reiniciar; una unidad fallida no se guarda', async () => {
  const dir = temporal();
  const rutaDatos = path.join(dir, 'simulado.json');
  const config = { rutaDatos, rutaSemilla, rutaFotos: dir, contrasenaSemilla: 'x', costoBcrypt: 4 };
  const a = await crearInfraestructura(config);
  const herVaz = (await a.repos.sucursales.buscarPorNombre('Her-Vaz')).id;
  await a.repos.existencias.descontar('DD-1110', herVaz, 30, 1);
  await a.repos.sucursales.crear({ nombre: 'Centro' });
  await assert.rejects(
    a.unidadDeTrabajo.ejecutar(async (tx) => {
      await tx.existencias.descontar('DD-1110', herVaz, 30, 1);
      throw new Error('falla');
    }),
  );
  const b = await crearInfraestructura(config);
  assert.equal((await b.repos.existencias.obtener('DD-1110', herVaz, 30)).pares, 2);
  assert.ok(await b.repos.sucursales.buscarPorNombre('centro'));
  assert.ok(Object.isFrozen(await b.repos.sucursales.buscarPorNombre('centro')), 'al cargar se normaliza y congela');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('escritura atómica: no deja archivos temporales', () => {
  const dir = temporal();
  const ruta = path.join(dir, 'a', 'b.json');
  escribirAtomico(ruta, '{"x":1}');
  escribirAtomico(ruta, '{"x":2}');
  assert.equal(fs.readFileSync(ruta, 'utf8'), '{"x":2}');
  assert.deepEqual(fs.readdirSync(path.dirname(ruta)), ['b.json']);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('npm run datos:reiniciar restaura la semilla', () => {
  const dir = temporal();
  const rutaDatos = path.join(dir, 'simulado.json');
  fs.writeFileSync(rutaDatos, '{"sucursales":[]}');
  const salida = execFileSync(process.execPath, [path.join(RAIZ, 'src/infraestructura/simulado/reiniciar.js')], {
    env: { ...process.env, RUTA_DATOS: rutaDatos, RUTA_FOTOS: dir, CONTRASENA_SEMILLA: 'x', NODE_ENV: 'test' },
    encoding: 'utf8',
  });
  assert.match(salida, /reiniciados desde la semilla/);
  assert.equal(JSON.parse(fs.readFileSync(rutaDatos, 'utf8')).productos.length, 9);
  fs.rmSync(dir, { recursive: true, force: true });
});
