// Ensamble de Express: estáticos, CSP, salud, cargador de rutas y tareas, y formato de errores (§11).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import request from 'supertest';
import { leerEntorno } from '../../../src/configuracion/entorno.js';
import { crearContenedor } from '../../../src/configuracion/contenedor.js';
import { crearApp } from '../../../src/app.js';
import { cargarTareas, listarModulos } from '../../../src/presentacion/rutas/index.js';
import { estadoSemilla } from '../../unitarias/comun/_infra.js';

const SRC = fileURLToPath(new URL('../../../src/', import.meta.url));
const errores = pathToFileURL(path.join(SRC, 'dominio', 'errores.js')).href;
const entornoBase = { NODE_ENV: 'test', CONTRASENA_SEMILLA: 'x', SECRETO_SESION: 's'.repeat(32), RUTA_FOTOS: os.tmpdir() };

let modulos;
let vistasPrueba;
let app;
let appProduccion;
const registro = [];

function escribirModulo(dir, nombre, archivos) {
  fs.mkdirSync(path.join(dir, nombre), { recursive: true });
  for (const [archivo, codigo] of Object.entries(archivos)) fs.writeFileSync(path.join(dir, nombre, archivo), codigo);
}

before(async () => {
  modulos = fs.mkdtempSync(path.join(os.tmpdir(), 'dd-modulos-'));
  vistasPrueba = fs.mkdtempSync(path.join(os.tmpdir(), 'dd-vistas-'));
  escribirModulo(modulos, 'demo', {
    'api.js': `import { ErrorConflicto, ErrorValidacion } from '${errores}';
export default function (router, { contenedor }) {
  router.get('/demo', async (req, res) => res.json({ modo: contenedor.modo, usuario: req.contexto.usuario }));
  router.get('/demo/conflicto', () => { throw new ErrorConflicto('M-VE-02', { modelo: 'Bota Roper Piel Miel', t: 30 }); });
  router.post('/demo/validacion', () => { throw new ErrorValidacion({ telefono: 'El teléfono debe tener 10 dígitos.' }); });
  router.get('/demo/roto', () => { throw new Error('detalle técnico secreto'); });
}`,
    'rutas.js': `import { ErrorSinPermiso } from '${errores}';
export const orden = 5;
export default function (router) {
  router.get('/demo-pagina', (req, res) => res.send('pagina demo'));
  router.get('/demo-prohibida', () => { throw new ErrorSinPermiso('M-PERM-01', { rol: 'vendedor', pantalla: 'Inventario' }); });
  router.get('/demo-rota', () => { throw new Error('detalle técnico secreto'); });
  router.get('/demo-include', (req, res) => res.render(${JSON.stringify(path.join(vistasPrueba, 'a', 'b', 'pagina.ejs'))}));
}`,
    'tareas.js': `export default [
  { nombre: 'inicio', alIniciar: true, ejecutar: async (deps) => { deps.registro.push('inicio'); } },
  { nombre: 'periodica', cadaMs: 3600000, ejecutar: async (deps) => { deps.registro.push('periodica'); } },
  { nombre: 'falla', alIniciar: true, ejecutar: async () => { throw new Error('falla controlada'); } },
];`,
  });
  // Vista anidada que incluye un componente real sin ruta relativa (P-2, D-23).
  fs.mkdirSync(path.join(vistasPrueba, 'a', 'b'), { recursive: true });
  fs.writeFileSync(
    path.join(vistasPrueba, 'a', 'b', 'pagina.ejs'),
    `<%- include('componentes/icono', { nombre: 'check' }) %>`,
  );
  escribirModulo(modulos, '_ignorado', { 'api.js': 'export default () => { throw new Error("no debe cargarse"); }' });

  const entorno = leerEntorno(entornoBase);
  const contenedor = await crearContenedor(entorno, { estadoInicial: estadoSemilla, rutaDatos: null });
  app = await crearApp({ contenedor, entorno }, { directorioModulos: modulos });
  const entornoProd = leerEntorno({ ...entornoBase, NODE_ENV: 'production' });
  appProduccion = await crearApp({ contenedor, entorno: entornoProd }, { directorioModulos: modulos });
});

after(() => {
  fs.rmSync(modulos, { recursive: true, force: true });
  fs.rmSync(vistasPrueba, { recursive: true, force: true });
});

test('"En construcción" en la portada mientras ningún módulo la atienda', async () => {
  const r = await request(app).get('/');
  assert.equal(r.status, 200);
  assert.match(r.text, /En construcción/);
});

test('vistas: include("componentes/x") funciona desde cualquier profundidad (P-2, D-23)', async () => {
  assert.deepEqual(app.get('views'), [path.join(SRC, 'presentacion', 'vistas')]);
  const r = await request(app).get('/demo-include');
  assert.equal(r.status, 200);
  assert.match(r.text, /<span class="material-symbols-rounded dd-icono" aria-hidden="true">check<\/span>/);
});

test('GET /api/v1/salud', async () => {
  const r = await request(app).get('/api/v1/salud');
  assert.equal(r.status, 200);
  assert.deepEqual(Object.keys(r.body).sort(), ['baseDatos', 'estado', 'version']);
  assert.equal(r.body.baseDatos, 'ok');
});

test('archivos estáticos: Bootstrap, Animate.css y el dominio como módulos ES', async () => {
  assert.equal((await request(app).get('/vendor/bootstrap/css/bootstrap.min.css')).status, 200);
  assert.equal((await request(app).get('/vendor/bootstrap/js/bootstrap.bundle.min.js')).status, 200);
  assert.equal((await request(app).get('/vendor/animate/animate.min.css')).status, 200);
  const dominio = await request(app).get('/js/dominio/reglas-campos/index.js');
  assert.equal(dominio.status, 200);
  assert.match(dominio.headers['content-type'], /javascript/);
});

test('cabeceras de seguridad: CSP con Google Fonts y sin x-powered-by', async () => {
  const r = await request(app).get('/api/v1/salud');
  const csp = r.headers['content-security-policy'];
  assert.match(csp, /style-src 'self' https:\/\/fonts\.googleapis\.com/);
  assert.match(csp, /font-src 'self' https:\/\/fonts\.gstatic\.com/);
  assert.match(csp, /script-src 'self'/);
  assert.equal(r.headers['x-powered-by'], undefined);
});

test('CSP de /sw.js: connect-src permite Google Fonts para la caché del Service Worker (D-43, C-0)', async () => {
  const r = await request(app).get('/sw.js');
  assert.equal(r.status, 200);
  const directivas = Object.fromEntries(
    r.headers['content-security-policy'].split(';').map((d) => d.trim().split(/\s+/)).map(([nombre, ...valores]) => [nombre, valores]),
  );
  assert.ok(directivas['connect-src'].includes("'self'"));
  assert.ok(directivas['connect-src'].includes('https://fonts.googleapis.com'));
  assert.ok(directivas['connect-src'].includes('https://fonts.gstatic.com'));
  // No se abren orígenes nuevos: los mismos que ya permitían style-src y font-src
  assert.deepEqual(directivas['connect-src'].filter((o) => o.startsWith('https:')).sort(), [
    ...directivas['style-src'].filter((o) => o.startsWith('https:')),
    ...directivas['font-src'].filter((o) => o.startsWith('https:')),
  ].sort());
});

test('el cargador monta api.js en /api/v1 y rutas.js en / (ignora carpetas con _)', async () => {
  assert.deepEqual(listarModulos(modulos).map((m) => m.nombre), ['demo']);
  const r = await request(app).get('/api/v1/demo');
  assert.deepEqual(r.body, { modo: 'simulado', usuario: null });
  assert.equal((await request(app).get('/demo-pagina')).text, 'pagina demo');
});

test('errores de la API con el formato y código de la §11', async () => {
  const conflicto = await request(app).get('/api/v1/demo/conflicto');
  assert.equal(conflicto.status, 409);
  assert.deepEqual(conflicto.body, { error: { tipo: 'conflicto', mensaje: 'Ya no hay existencia suficiente de Bota Roper Piel Miel talla 30.', campos: {} } });

  const validacion = await request(app).post('/api/v1/demo/validacion').send({});
  assert.equal(validacion.status, 400);
  assert.deepEqual(validacion.body.error.campos, { telefono: 'El teléfono debe tener 10 dígitos.' });

  const noExiste = await request(app).get('/api/v1/no-existe');
  assert.equal(noExiste.status, 404);
  assert.equal(noExiste.body.error.tipo, 'no_encontrado');

  const jsonMalo = await request(app).post('/api/v1/demo/validacion').set('Content-Type', 'application/json').send('{malo');
  assert.equal(jsonMalo.status, 400);
  assert.equal(jsonMalo.body.error.tipo, 'validacion');
});

test('un error inesperado responde 500 interno sin detalles técnicos', async () => {
  const errorOriginal = console.error;
  console.error = () => {};
  try {
    const api = await request(appProduccion).get('/api/v1/demo/roto');
    assert.equal(api.status, 500);
    assert.deepEqual(api.body, { error: { tipo: 'interno', mensaje: 'Ocurrió un error inesperado. Inténtalo de nuevo.', campos: {} } });
    const pagina = await request(appProduccion).get('/demo-rota').set('Accept', 'text/html');
    assert.equal(pagina.status, 500);
    assert.doesNotMatch(pagina.text, /secreto|at /);
    assert.match(pagina.text, /Algo salió mal/);
  } finally {
    console.error = errorOriginal;
  }
});

test('páginas de error: 404 y acceso denegado (403) con el rol y la pantalla', async () => {
  const p404 = await request(app).get('/no-existe').set('Accept', 'text/html');
  assert.equal(p404.status, 404);
  assert.match(p404.headers['content-type'], /html/);
  assert.match(p404.text, /No encontramos esta página/);
  const p403 = await request(app).get('/demo-prohibida').set('Accept', 'text/html');
  assert.equal(p403.status, 403);
  assert.match(p403.text, /Tu rol \(Vendedor\) no tiene permiso para ver Inventario\./);
});

test('cargador de tareas: alIniciar, periódicas y una falla no detiene a las demás', async () => {
  const errorOriginal = console.error;
  console.error = () => {};
  const programadas = [];
  try {
    const r = await cargarTareas({ registro }, { directorio: modulos, programar: (fn, ms) => programadas.push({ fn, ms }), cancelar: () => {} });
    assert.deepEqual(r.tareas, ['demo:inicio', 'demo:periodica', 'demo:falla']);
    assert.deepEqual(registro, ['inicio']);
    assert.deepEqual(programadas.map((p) => p.ms), [3600000]);
    await programadas[0].fn();
    assert.deepEqual(registro, ['inicio', 'periodica']);
    r.detener();
  } finally {
    console.error = errorOriginal;
  }
});

test('entorno: MODO_DATOS inválido y producción sin SECRETO_SESION fallan con mensaje claro', () => {
  assert.throws(() => leerEntorno({ MODO_DATOS: 'mysql' }), /MODO_DATOS/);
  assert.throws(() => leerEntorno({ NODE_ENV: 'production' }), /SECRETO_SESION/);
  const e = leerEntorno({ NODE_ENV: 'test', WHATSAPP_GENERAL: '418 123 4567' });
  assert.equal(e.modoDatos, 'simulado');
  assert.equal(e.whatsappGeneral, '4181234567');
  assert.equal(e.puerto, 3000);
});

test('contenedor: modo postgres sin implementación falla con un mensaje claro', async () => {
  const entorno = leerEntorno({ ...entornoBase, MODO_DATOS: 'postgres' });
  const existe = fs.existsSync(path.join(SRC, 'infraestructura', 'postgres', 'index.js'));
  if (existe) return; // el backend ya la creó: este caso deja de aplicar
  await assert.rejects(crearContenedor(entorno), /src\/infraestructura\/postgres\/index\.js/);
});
