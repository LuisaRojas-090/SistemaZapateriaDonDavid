// API /api/v1/punto-de-venta/productos y /api/v1/ventas, y página K3 (agente 10).
// Escenario 12 (venta de 2 modelos de punta a punta) y escenario 13 (dos peticiones HTTP simultáneas por el
// último par, en el modo simulado), idempotencia por idOperacion, permisos por rol y sucursal.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { crearAppDePrueba, datosDe, entrar } from './_app.js';

const DON_DAVID = 1;
const EL_INGE = 2;
const HER_VAZ = 3;

async function conSesion(app, usuario, sucursalTrabajo) {
  const agente = request.agent(app);
  const r = await entrar(agente, usuario);
  assert.equal(r.status, 303, `inicio de sesión de ${usuario}`);
  if (sucursalTrabajo) {
    const s = await agente.put('/api/v1/sesion/sucursal-trabajo').send({ sucursalId: sucursalTrabajo });
    assert.equal(s.status, 200);
  }
  return agente;
}

const venta = (datos = {}) => ({
  sucursalId: EL_INGE,
  formaPago: 'Efectivo',
  partidas: [{ sku: 'DD-1110', talla: 27, pares: 1 }],
  idOperacion: randomUUID(),
  ...datos,
});

test('GET /punto-de-venta/productos: forma del contrato, vendedor fijo en su sucursal, admin elige, sin caché', async (t) => {
  const ctx = await crearAppDePrueba();
  t.after(ctx.limpiar);
  const vendedor = await conSesion(ctx.app, 'vendedor');

  const r = await vendedor.get('/api/v1/punto-de-venta/productos');
  assert.equal(r.status, 200);
  assert.equal(r.headers['cache-control'], 'no-store');
  assert.deepEqual(Object.keys(r.body).sort(), ['marcas', 'productos', 'sucursal']);
  assert.equal(r.body.sucursal.nombre, 'El Inge');
  assert.ok(r.body.productos.length > 0);
  assert.ok(r.body.productos.every((p) => p.tallas.length > 0 && p.tallas.every((x) => x.pares > 0)));
  assert.equal((await vendedor.get(`/api/v1/punto-de-venta/productos?sucursal=${EL_INGE}`)).status, 200);
  const otra = await vendedor.get(`/api/v1/punto-de-venta/productos?sucursal=${DON_DAVID}`);
  assert.equal(otra.status, 403);
  assert.equal(otra.body.error.tipo, 'sin_permiso');

  const admin = await conSesion(ctx.app, 'admin');
  assert.equal((await admin.get('/api/v1/punto-de-venta/productos')).body.sucursal.nombre, 'Don David');
  assert.equal((await admin.get(`/api/v1/punto-de-venta/productos?sucursal=${HER_VAZ}`)).body.sucursal.nombre, 'Her-Vaz');
  assert.equal((await admin.get('/api/v1/punto-de-venta/productos?sucursal=99')).status, 404);
});

test('sin sesión → 401; cliente → 403 en los tres endpoints; vendedor no lista ventas (403)', async (t) => {
  const ctx = await crearAppDePrueba();
  t.after(ctx.limpiar);
  const anonimo = request(ctx.app);
  assert.equal((await anonimo.get('/api/v1/punto-de-venta/productos')).status, 401);
  assert.equal((await anonimo.post('/api/v1/ventas').send(venta())).status, 401);
  assert.equal((await anonimo.get('/api/v1/ventas')).status, 401);

  const cliente = await conSesion(ctx.app, 'cliente1');
  assert.equal((await cliente.get('/api/v1/punto-de-venta/productos')).status, 403);
  assert.equal((await cliente.post('/api/v1/ventas').send(venta())).status, 403);
  assert.equal((await cliente.get('/api/v1/ventas')).status, 403);

  const vendedor = await conSesion(ctx.app, 'vendedor');
  assert.equal((await vendedor.get('/api/v1/ventas')).status, 403);
});

test('escenario 12 por API: venta de 2 modelos → 201, existencias, folio consecutivo, movimientos y GET /ventas', async (t) => {
  const ctx = await crearAppDePrueba();
  t.after(ctx.limpiar);
  const { app, contenedor } = ctx;
  const vendedor = await conSesion(app, 'vendedor');
  const antes = (await contenedor.repos.existencias.obtener('DD-1140', EL_INGE, 27)).pares;

  const r1 = await vendedor.post('/api/v1/ventas').send(
    venta({ formaPago: 'Transferencia', partidas: [{ sku: 'DD-1110', talla: 27, pares: 1, precio: 1 }, { sku: 'DD-1140', talla: 27, pares: 2 }], total: 3 }),
  );
  assert.equal(r1.status, 201, JSON.stringify(r1.body));
  const v = r1.body.venta;
  assert.match(v.folio, /^V-\d{6}$/);
  assert.equal(v.origen, 'Mostrador');
  assert.equal(v.sucursal, 'El Inge');
  assert.equal(v.formaPago, 'Transferencia');
  assert.equal(v.total, 1299 + 1250 * 2);
  assert.equal(v.partidas.length, 2);
  assert.ok(v.registro);
  assert.equal((await contenedor.repos.existencias.obtener('DD-1140', EL_INGE, 27)).pares, antes - 2);

  const r2 = await vendedor.post('/api/v1/ventas').send(venta());
  assert.equal(Number(r2.body.venta.folio.slice(2)), Number(v.folio.slice(2)) + 1);

  const movs = (await contenedor.repos.movimientos.listar({ tipo: 'Venta' })).elementos;
  assert.equal(movs.filter((m) => m.motivo === 'Venta en mostrador').length, 3);

  const admin = await conSesion(app, 'admin');
  const lista = await admin.get(`/api/v1/ventas?sucursal=${EL_INGE}`);
  assert.equal(lista.status, 200);
  assert.deepEqual(lista.body.ventas.map((x) => x.folio), [r2.body.venta.folio, v.folio].sort().reverse());
  const encargado = await conSesion(app, 'encargado');
  assert.deepEqual((await encargado.get('/api/v1/ventas')).body.ventas, []); // Don David no tiene ventas
  assert.equal((await encargado.get(`/api/v1/ventas?sucursal=${EL_INGE}`)).status, 403);
});

test('idempotencia por API: mismo idOperacion → 200 con la misma venta; un 409 repetido devuelve el mismo 409', async (t) => {
  const ctx = await crearAppDePrueba();
  t.after(ctx.limpiar);
  const vendedor = await conSesion(ctx.app, 'vendedor');
  const cuerpo = venta();
  const a = await vendedor.post('/api/v1/ventas').send(cuerpo);
  const b = await vendedor.post('/api/v1/ventas').send(cuerpo);
  assert.equal(a.status, 201);
  assert.equal(b.status, 200);
  assert.deepEqual(b.body, a.body);
  assert.equal((await ctx.contenedor.repos.ventas.listar()).length, 1);

  const sinExistencia = venta({ partidas: [{ sku: 'DD-1201', talla: 25, pares: 50 }] });
  const c = await vendedor.post('/api/v1/ventas').send(sinExistencia);
  const d = await vendedor.post('/api/v1/ventas').send(sinExistencia);
  assert.equal(c.status, 409);
  assert.equal(d.status, 409);
  assert.deepEqual(d.body, c.body);
  assert.match(c.body.error.mensaje, /^Ya no hay existencia suficiente de .+ talla 25\.$/);
  assert.equal(c.body.error.campos.partidas, c.body.error.mensaje);
});

test('errores del contrato: 400 (M-VE-01, F13, idOperacion), 403 (vendedor en otra sucursal), 404 (SKU)', async (t) => {
  const ctx = await crearAppDePrueba();
  t.after(ctx.limpiar);
  const vendedor = await conSesion(ctx.app, 'vendedor');

  const vacia = await vendedor.post('/api/v1/ventas').send(venta({ partidas: [] }));
  assert.equal(vacia.status, 400);
  assert.equal(vacia.body.error.tipo, 'validacion');
  assert.equal(vacia.body.error.campos.partidas, 'Agrega al menos un artículo al ticket.');

  const mala = await vendedor.post('/api/v1/ventas').send(venta({ formaPago: 'Fiado' }));
  assert.equal(mala.status, 400);
  assert.ok(mala.body.error.campos.formaPago);

  const sinId = await vendedor.post('/api/v1/ventas').send(venta({ idOperacion: undefined }));
  assert.equal(sinId.status, 400);
  assert.ok(sinId.body.error.campos.idOperacion);

  const otra = await vendedor.post('/api/v1/ventas').send(venta({ sucursalId: DON_DAVID, partidas: [{ sku: 'DD-1045', talla: 25, pares: 1 }] }));
  assert.equal(otra.status, 403);
  assert.equal((await ctx.contenedor.repos.existencias.obtener('DD-1045', DON_DAVID, 25)).pares, 8);

  const sku = await vendedor.post('/api/v1/ventas').send(venta({ partidas: [{ sku: 'XX-1', talla: 25, pares: 1 }] }));
  assert.equal(sku.status, 404);
  assert.equal(sku.body.error.tipo, 'no_encontrado');

  const json = await vendedor.post('/api/v1/ventas').set('Content-Type', 'application/json').send('{"roto":');
  assert.equal(json.status, 400);
});

test('escenario 13: dos peticiones HTTP simultáneas por el último par → una 201 y otra 409 M-VE-02; existencia 0', async (t) => {
  const ctx = await crearAppDePrueba();
  t.after(ctx.limpiar);
  const { app, contenedor } = ctx;
  const servidor = app.listen(0);
  t.after(() => servidor.close());
  const base = `http://127.0.0.1:${servidor.address().port}`;

  // Dos cajas distintas en El Inge: el vendedor y el admin.
  const vendedor = request.agent(base);
  const admin = request.agent(base);
  assert.equal((await entrar(vendedor, 'vendedor')).status, 303);
  assert.equal((await entrar(admin, 'admin')).status, 303);
  await contenedor.repos.existencias.fijar('DD-1201', EL_INGE, 25, 1);
  const partidas = [{ sku: 'DD-1201', talla: 25, pares: 1 }];

  const [a, b] = await Promise.all([
    vendedor.post('/api/v1/ventas').send(venta({ partidas })),
    admin.post('/api/v1/ventas').send(venta({ partidas })),
  ]);
  const estados = [a.status, b.status].sort();
  assert.deepEqual(estados, [201, 409]);
  const rechazo = a.status === 409 ? a : b;
  assert.equal(rechazo.body.error.tipo, 'conflicto');
  assert.match(rechazo.body.error.mensaje, /^Ya no hay existencia suficiente de .+ talla 25\.$/);
  assert.equal((await contenedor.repos.existencias.obtener('DD-1201', EL_INGE, 25)).pares, 0);
  assert.equal((await contenedor.repos.ventas.listar()).length, 1);
  assert.equal((await contenedor.repos.movimientos.listar({ tipo: 'Venta' })).elementos.length, 1);

  // La rejilla recargada ya no ofrece esa talla
  const recarga = await vendedor.get('/api/v1/punto-de-venta/productos');
  const p = recarga.body.productos.find((x) => x.sku === 'DD-1201');
  assert.ok(!p || !p.tallas.some((x) => x.talla === 25));
});

test('página K3: personal 200 con datos incrustados y textos; admin con ?sucursal; cliente y anónimo → solo personal', async (t) => {
  const ctx = await crearAppDePrueba();
  t.after(ctx.limpiar);
  const { app } = ctx;

  const vendedor = await conSesion(app, 'vendedor');
  const r = await vendedor.get('/panel/punto-de-venta');
  assert.equal(r.status, 200);
  assert.match(r.text, /<h1[^>]*>Punto de venta<\/h1>/);
  assert.match(r.text, /Mostrando existencias de tu sucursal asignada/);
  assert.match(r.text, /Cobrar y finalizar venta/);
  assert.match(r.text, /El ticket está vacío\./);
  assert.match(r.text, /Total a pagar/);
  assert.match(r.text, /\/js\/punto-de-venta\/punto-de-venta\.js/);
  assert.match(r.text, /<select[^>]*id="dd-pdv-sucursal"[^>]*disabled/);
  const datos = datosDe(r.text, 'dd-datos-punto-de-venta');
  assert.equal(datos.sucursal.nombre, 'El Inge');
  assert.equal(datos.esAdmin, false);
  assert.equal(datos.formaPagoPredeterminada, 'Efectivo');
  assert.ok(datos.productos.length > 0);
  // ?sucursal se ignora para quien no es admin
  assert.equal(datosDe((await vendedor.get(`/panel/punto-de-venta?sucursal=${DON_DAVID}`)).text, 'dd-datos-punto-de-venta').sucursal.nombre, 'El Inge');

  const admin = await conSesion(app, 'admin');
  const ra = await admin.get(`/panel/punto-de-venta?sucursal=${HER_VAZ}`);
  assert.equal(ra.status, 200);
  assert.match(ra.text, /Elige la sucursal en la que se realiza la venta/);
  assert.doesNotMatch(ra.text, /<select[^>]*id="dd-pdv-sucursal"[^>]*disabled/);
  const da = datosDe(ra.text, 'dd-datos-punto-de-venta');
  assert.equal(da.sucursal.nombre, 'Her-Vaz');
  assert.deepEqual(da.sucursales.map((s) => s.nombre), ['Don David', 'El Inge', 'Her-Vaz']);
  assert.equal(datosDe((await admin.get('/panel/punto-de-venta?sucursal=4')).text, 'dd-datos-punto-de-venta').sucursal.nombre, 'Don David');

  const encargado = await conSesion(app, 'encargado');
  assert.equal((await encargado.get('/panel/punto-de-venta')).status, 200);

  const cliente = await conSesion(app, 'cliente1');
  assert.equal((await cliente.get('/panel/punto-de-venta')).status, 401);
  assert.equal((await request(app).get('/panel/punto-de-venta')).status, 401);
});
