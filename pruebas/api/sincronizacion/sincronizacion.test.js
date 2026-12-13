// POST /api/v1/sincronizacion, página "Sin conexión", indicador del panel y Service Worker (agente 13).
// Escenario 19 por API: la venta hecha sin conexión se aplica una sola vez aunque se reenvíe (también con dos
// reenvíos simultáneos) y una venta sin existencia al sincronizar queda rechazada ("Con conflicto").
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { crearAppDePrueba, entrar } from './_app.js';

const EL_INGE = 2;

async function conSesion(app, usuario) {
  const agente = request.agent(app);
  const r = await entrar(agente, usuario);
  assert.equal(r.status, 303, `inicio de sesión de ${usuario}`);
  return agente;
}

const opVenta = (datos = {}, extra = {}) => {
  const idOperacion = randomUUID();
  return {
    idOperacion,
    tipo: 'venta',
    usuario: 'vendedor',
    sucursalId: EL_INGE,
    creadaEn: new Date().toISOString(),
    datos: { sucursalId: EL_INGE, formaPago: 'Efectivo', partidas: [{ sku: 'DD-1110', talla: 27, pares: 1 }], idOperacion, ...datos },
    ...extra,
  };
};

test('POST /sincronizacion: 401 sin sesión, 403 cliente, 400 sin operaciones o JSON mal formado', async (t) => {
  const ctx = await crearAppDePrueba();
  t.after(ctx.limpiar);
  const anonimo = await request(ctx.app).post('/api/v1/sincronizacion').send({ operaciones: [] });
  assert.equal(anonimo.status, 401);
  assert.equal(anonimo.body.error.tipo, 'no_autenticado');

  const cliente = await conSesion(ctx.app, 'cliente1');
  const r403 = await cliente.post('/api/v1/sincronizacion').send({ operaciones: [] });
  assert.equal(r403.status, 403);

  const vendedor = await conSesion(ctx.app, 'vendedor');
  const r400 = await vendedor.post('/api/v1/sincronizacion').send({});
  assert.equal(r400.status, 400);
  assert.equal(r400.body.error.tipo, 'validacion');
  assert.ok(r400.body.error.campos.operaciones);
  const mal = await vendedor.post('/api/v1/sincronizacion').set('Content-Type', 'application/json').send('{"operaciones": [');
  assert.equal(mal.status, 400);
  const vacio = await vendedor.post('/api/v1/sincronizacion').send({ operaciones: [] });
  assert.equal(vacio.status, 200);
  assert.deepEqual(vacio.body, []);
});

test('escenario 19 por API: se aplica una sola vez aunque se reenvíe (también en paralelo) y sin existencia queda rechazada', async (t) => {
  const ctx = await crearAppDePrueba();
  t.after(ctx.limpiar);
  const { app, contenedor } = ctx;
  const vendedor = await conSesion(app, 'vendedor');
  const disponibles = (await contenedor.repos.existencias.obtener('DD-1110', EL_INGE, 27)).pares;

  const buena = opVenta();
  const sinExistencia = opVenta({ partidas: [{ sku: 'DD-1110', talla: 27, pares: disponibles + 1 }] });
  const lote = { operaciones: [buena, sinExistencia] };

  const r = await vendedor.post('/api/v1/sincronizacion').send(lote);
  assert.equal(r.status, 200);
  assert.equal(r.headers['cache-control'], 'no-store');
  assert.equal(r.body.length, 2);
  assert.deepEqual(Object.keys(r.body[0]).sort(), ['folio', 'idOperacion', 'resultado']);
  assert.equal(r.body[0].resultado, 'aplicada');
  assert.match(r.body[0].folio, /^V-\d{6}$/);
  assert.equal(r.body[1].resultado, 'rechazada');
  assert.deepEqual(Object.keys(r.body[1].error).sort(), ['campos', 'mensaje', 'tipo']);
  assert.equal(r.body[1].error.tipo, 'conflicto');

  // Reenvío (p. ej. se cortó la red antes de recibir la respuesta) y dos reenvíos simultáneos.
  const [otra, p1, p2] = await Promise.all([
    vendedor.post('/api/v1/sincronizacion').send(lote),
    vendedor.post('/api/v1/sincronizacion').send(lote),
    vendedor.post('/api/v1/sincronizacion').send(lote),
  ]);
  for (const x of [otra, p1, p2]) assert.deepEqual(x.body, r.body);

  const ventas = await contenedor.repos.ventas.listar({});
  assert.equal(ventas.filter((v) => v.idOperacion === buena.idOperacion).length, 1);
  assert.equal(ventas.length, 1);
  assert.equal((await contenedor.repos.existencias.obtener('DD-1110', EL_INGE, 27)).pares, disponibles - 1);

  // La misma venta por la ruta normal devuelve la misma (200, no 201): mismo caso de uso, misma idempotencia.
  const normal = await vendedor.post('/api/v1/ventas').send(buena.datos);
  assert.equal(normal.status, 200);
  assert.equal(normal.body.venta.folio, r.body[0].folio);
});

test('operación de otro usuario → rechazada sin_permiso; acciones de apartado con folio desde la cola', async (t) => {
  const ctx = await crearAppDePrueba();
  t.after(ctx.limpiar);
  const cliente = await conSesion(ctx.app, 'cliente1');
  const ap = await cliente.post('/api/v1/apartados').send({ sku: 'DD-1110', sucursalId: 3, talla: 30, pares: 1 });
  assert.equal(ap.status, 201);
  const folio = ap.body.apartado.folio;

  const admin = await conSesion(ctx.app, 'admin');
  const r = await admin.post('/api/v1/sincronizacion').send({
    operaciones: [
      { ...opVenta(), usuario: 'vendedor' },
      { idOperacion: randomUUID(), tipo: 'confirmacion', usuario: 'admin', sucursalId: 3, folio, datos: { folio } },
      { idOperacion: randomUUID(), tipo: 'anticipo', usuario: 'admin', sucursalId: 3, folio, datos: { folio, monto: 1, formaPago: 'Efectivo' } },
    ],
  });
  assert.equal(r.status, 200);
  assert.equal(r.body[0].resultado, 'rechazada');
  assert.equal(r.body[0].error.tipo, 'sin_permiso');
  assert.deepEqual(r.body[1], { idOperacion: r.body[1].idOperacion, resultado: 'aplicada', folio });
  assert.equal(r.body[2].resultado, 'rechazada', 'anticipo menor al 10 % (M-AP-03)');
  assert.equal(r.body[2].error.tipo, 'validacion');
  assert.equal((await ctx.contenedor.repos.apartados.obtener(folio)).estado, 'Confirmada');
});

test('página "Sin conexión": 200 para el personal, layout simple con el texto literal; sin sesión pide iniciar sesión', async (t) => {
  const ctx = await crearAppDePrueba();
  t.after(ctx.limpiar);
  const vendedor = await conSesion(ctx.app, 'vendedor');
  const r = await vendedor.get('/panel/sin-conexion');
  assert.equal(r.status, 200);
  assert.match(r.text, /<h1[^>]*>Sin conexión<\/h1>/);
  assert.match(r.text, /Esta pantalla necesita haberse abierto al menos una vez con internet\./);
  assert.match(r.text, /href=""/);
  const anonimo = await request(ctx.app).get('/panel/sin-conexion');
  assert.notEqual(anonimo.status, 200);
});

test('indicador en la barra del panel (con su script y la versión) y NO en el sitio público; /sw.js con alcance /panel/', async (t) => {
  const ctx = await crearAppDePrueba();
  t.after(ctx.limpiar);
  const vendedor = await conSesion(ctx.app, 'vendedor');
  const panel = await vendedor.get('/panel/punto-de-venta');
  assert.equal(panel.status, 200);
  assert.match(panel.text, /data-dd-sincronizacion>/);
  assert.match(panel.text, /data-dd-sinc\s[^>]*data-usuario="vendedor"/);
  assert.match(panel.text, /data-sucursal="2"/);
  assert.match(panel.text, /data-version="\d+\.\d+\.\d+"/);
  assert.match(panel.text, /<script type="module" src="\/js\/sincronizacion\/indicador.js"><\/script>/);
  assert.match(panel.text, /id="dd-modal-sincronizacion"/);
  assert.match(panel.text, /aria-live="polite" data-dd-sinc-anuncio/);

  // El sitio público no carga el indicador ni registra el Service Worker.
  const publico = await vendedor.get('/catalogo');
  assert.equal(publico.status, 200);
  assert.doesNotMatch(publico.text, /sincronizacion\/indicador\.js|sw\.js/);

  const sw = await request(ctx.app).get('/sw.js?v=0.1.0');
  assert.equal(sw.status, 200);
  assert.match(sw.headers['content-type'], /javascript/);
  assert.match(sw.text, /dd-v\$\{VERSION\}/);
  assert.match(sw.text, /request\.method !== 'GET'\) return/);
  const indicador = await request(ctx.app).get('/js/sincronizacion/indicador.js');
  assert.match(indicador.text, /scope: '\/panel\/'/);
});
