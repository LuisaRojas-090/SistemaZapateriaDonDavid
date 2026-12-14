// API /api/v1/traspasos y /api/v1/movimientos, y páginas K5 y K6 (agente 11).
// Escenario 14 de punta a punta por HTTP (con "Trabajando en"), formato de errores §11, permisos 4.2,
// destinos sin sucursales inactivas (escenario 16), filtros de K6 en la URL y la venta de K3 visible en K6 (escenario 12).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { crearAppDePrueba, datosDe, entrar } from './_app.js';

const DON_DAVID = 1;
const EL_INGE = 2;
const HER_VAZ = 3;
const CERRADA = 4;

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

const pares = async (contenedor, sku, suc, talla) => (await contenedor.repos.existencias.obtener(sku, suc, talla))?.pares ?? 0;

test('escenario 14 por HTTP: envío, El Inge no recibe (403), Her-Vaz recibe (200) y suma; otro cancelado regresa', async (t) => {
  const ctx = await crearAppDePrueba();
  t.after(ctx.limpiar);
  const encargado = await conSesion(ctx.app, 'encargado'); // Don David
  const vendedor = await conSesion(ctx.app, 'vendedor'); // El Inge

  const envio = await encargado.post('/api/v1/traspasos').send({ destino: HER_VAZ, sku: 'DD-1110', talla: 28, pares: 2, nota: 'en la tarde' });
  assert.equal(envio.status, 201);
  assert.equal(envio.headers['cache-control'], 'no-store');
  const { traspaso } = envio.body;
  assert.equal(traspaso.folio, 'T-000001');
  assert.equal(traspaso.estado, 'En tránsito');
  for (const campo of ['origen', 'destino', 'para', 'color', 'puedeRecibir', 'puedeCancelar', 'envio', 'recepcion', 'cancelacion', 'origenId', 'destinoId', 'paraUsuarioId', 'nota']) {
    assert.ok(campo in traspaso, campo);
  }
  assert.equal(await pares(ctx.contenedor, 'DD-1110', DON_DAVID, 28), 4);

  const lista = await vendedor.get('/api/v1/traspasos');
  assert.equal(lista.status, 200);
  assert.deepEqual(Object.keys(lista.body).sort(), ['enTransito', 'traspasos']);
  assert.equal(lista.body.enTransito, 1);
  assert.equal(lista.body.traspasos[0].puedeRecibir, false);

  const negada = await vendedor.post('/api/v1/traspasos/T-000001/recepcion');
  assert.equal(negada.status, 403);
  assert.equal(negada.body.error.tipo, 'sin_permiso');
  assert.equal(negada.body.error.mensaje, 'No tienes permiso para realizar esta acción.');

  // El vendedor cubre Her-Vaz ("Trabajando en", D-07) y ya puede recibir.
  assert.equal((await vendedor.put('/api/v1/sesion/sucursal-trabajo').send({ sucursalId: HER_VAZ })).status, 200);
  assert.equal((await vendedor.get('/api/v1/traspasos')).body.traspasos[0].puedeRecibir, true);
  const recibido = await vendedor.post('/api/v1/traspasos/T-000001/recepcion');
  assert.equal(recibido.status, 200);
  assert.equal(recibido.body.traspaso.estado, 'Recibido');
  assert.equal(await pares(ctx.contenedor, 'DD-1110', HER_VAZ, 28), 10);

  const doble = await vendedor.post('/api/v1/traspasos/T-000001/recepcion');
  assert.equal(doble.status, 409);
  assert.deepEqual(doble.body, { error: { tipo: 'conflicto', mensaje: 'Este traspaso ya fue recibido.', campos: {} } });

  const otro = await encargado.post('/api/v1/traspasos').send({ destino: HER_VAZ, sku: 'DD-1110', talla: 27, pares: 1 });
  assert.equal((await vendedor.post(`/api/v1/traspasos/${otro.body.traspaso.folio}/cancelacion`)).status, 403, 'Her-Vaz no es el origen');
  const cancelado = await encargado.post(`/api/v1/traspasos/${otro.body.traspaso.folio}/cancelacion`);
  assert.equal(cancelado.status, 200);
  assert.equal(cancelado.body.traspaso.estado, 'Cancelado');
  assert.equal(await pares(ctx.contenedor, 'DD-1110', DON_DAVID, 27), 5);

  const filtrados = await vendedor.get('/api/v1/traspasos?estado=Cancelado');
  assert.deepEqual(filtrados.body.traspasos.map((x) => x.folio), ['T-000002']);
  const enTransito = await vendedor.get('/api/v1/traspasos?estado=En%20tr%C3%A1nsito');
  assert.equal(enTransito.body.traspasos.length, 0);
  assert.equal(enTransito.body.enTransito, 0);
});

test('POST /traspasos: 400 con todos los campos de F9, destino inactivo, 403 por otro origen, 404 por SKU', async (t) => {
  const ctx = await crearAppDePrueba();
  t.after(ctx.limpiar);
  const encargado = await conSesion(ctx.app, 'encargado');
  const admin = await conSesion(ctx.app, 'admin');

  const vacio = await encargado.post('/api/v1/traspasos').send({});
  assert.equal(vacio.status, 400);
  assert.equal(vacio.body.error.tipo, 'validacion');
  assert.deepEqual(Object.keys(vacio.body.error.campos).sort(), ['destino', 'pares', 'sku', 'talla']);

  const inactivo = await admin.post('/api/v1/traspasos').send({ origen: DON_DAVID, destino: CERRADA, sku: 'DD-1110', talla: 27, pares: 1 });
  assert.equal(inactivo.status, 400);
  assert.equal(inactivo.body.error.campos.destino, 'Elige la sucursal destino.');

  const muchos = await encargado.post('/api/v1/traspasos').send({ destino: HER_VAZ, sku: 'DD-1110', talla: 27, pares: 50 });
  assert.equal(muchos.status, 400);
  assert.equal(muchos.body.error.campos.pares, 'Solo hay 5 par(es) de esa talla en Don David.');

  const otroOrigen = await encargado.post('/api/v1/traspasos').send({ origen: EL_INGE, destino: HER_VAZ, sku: 'DD-1110', talla: 27, pares: 1 });
  assert.equal(otroOrigen.status, 403);
  const sku = await encargado.post('/api/v1/traspasos').send({ destino: HER_VAZ, sku: 'NO-EXISTE', talla: 27, pares: 1 });
  assert.equal(sku.status, 404);
  assert.equal((await encargado.post('/api/v1/traspasos/T-000099/recepcion')).status, 404);

  // el admin elige origen
  const desdeInge = await admin.post('/api/v1/traspasos').send({ origen: EL_INGE, destino: HER_VAZ, sku: 'DD-1110', talla: 29, pares: 3 });
  assert.equal(desdeInge.status, 201);
  assert.equal(desdeInge.body.traspaso.origen, 'El Inge');
  assert.equal(desdeInge.body.traspaso.envio.sucursalBase, 'Todas');
});

test('sin sesión → 401; cliente → 403 en todos los endpoints de traspasos y movimientos', async (t) => {
  const ctx = await crearAppDePrueba();
  t.after(ctx.limpiar);
  const anonimo = request(ctx.app);
  const cliente = await conSesion(ctx.app, 'cliente1');
  const llamadas = [
    (a) => a.get('/api/v1/traspasos'),
    (a) => a.post('/api/v1/traspasos').send({}),
    (a) => a.post('/api/v1/traspasos/T-000001/recepcion'),
    (a) => a.post('/api/v1/traspasos/T-000001/cancelacion'),
    (a) => a.get('/api/v1/movimientos'),
  ];
  for (const llamar of llamadas) {
    assert.equal((await llamar(anonimo)).status, 401);
    assert.equal((await llamar(cliente)).status, 403);
  }
});

test('GET /movimientos: forma del contrato, la venta de K3 y el traspaso aparecen, filtros combinados y páginas', async (t) => {
  const ctx = await crearAppDePrueba();
  t.after(ctx.limpiar);
  const vendedor = await conSesion(ctx.app, 'vendedor'); // El Inge
  const encargado = await conSesion(ctx.app, 'encargado');
  const venta = await vendedor.post('/api/v1/ventas').send({ sucursalId: EL_INGE, formaPago: 'Tarjeta de débito', partidas: [{ sku: 'DD-1110', talla: 27, pares: 1 }, { sku: 'DD-1045', talla: 27, pares: 1 }], idOperacion: randomUUID() });
  assert.equal(venta.status, 201);
  await encargado.post('/api/v1/traspasos').send({ destino: EL_INGE, sku: 'DD-1045', talla: 28, pares: 1 });

  const r = await vendedor.get('/api/v1/movimientos');
  assert.equal(r.status, 200);
  assert.deepEqual(Object.keys(r.body).sort(), ['empleados', 'hayMas', 'movimientos', 'pagina', 'porPagina', 'total']);
  assert.equal(r.body.porPagina, 50);
  assert.equal(r.body.total, 3);
  assert.deepEqual(r.body.movimientos.map((m) => m.tipo), ['Traspaso', 'Venta', 'Venta']);
  const v = r.body.movimientos.find((m) => m.tipo === 'Venta');
  assert.equal(v.motivo, 'Venta en mostrador');
  assert.equal(v.sucursal, 'El Inge');
  assert.equal(v.color, 'dorado');

  const enc = r.body.empleados.find((e) => e.usuario === 'encargado');
  const combinado = await vendedor.get(`/api/v1/movimientos?sucursal=${EL_INGE}&empleado=${enc.id}&tipo=Traspaso`);
  assert.equal(combinado.body.total, 1);
  assert.equal(combinado.body.movimientos[0].destino, 'El Inge');
  assert.equal((await vendedor.get(`/api/v1/movimientos?sucursal=${DON_DAVID}&tipo=Venta`)).body.total, 0);
  assert.equal((await vendedor.get('/api/v1/movimientos?pagina=2')).body.movimientos.length, 0);
  // no hay rutas de escritura
  assert.equal((await encargado.post('/api/v1/movimientos').send({})).status, 404);
  assert.equal((await encargado.delete('/api/v1/movimientos/1')).status, 404);
});

test('página K5: datos del formulario por rol, destinos solo activos, filtro desde la URL; sin sesión → solo personal', async (t) => {
  const ctx = await crearAppDePrueba();
  t.after(ctx.limpiar);
  const vendedor = await conSesion(ctx.app, 'vendedor');
  const p = await vendedor.get('/panel/traspasos?estado=Recibido');
  assert.equal(p.status, 200);
  assert.match(p.text, /<h1[^>]*>.*Traspasos entre sucursales<\/h1>/s);
  assert.match(p.text, /Al enviar, los pares salen de la sucursal origen/);
  assert.match(p.text, /Enviar traspaso/);
  const datos = datosDe(p.text, 'dd-datos-traspasos');
  assert.equal(datos.esAdmin, false);
  assert.deepEqual(datos.origenes.map((s) => s.nombre), ['El Inge']);
  assert.ok(!datos.destinos.some((s) => s.id === CERRADA), 'sin sucursales inactivas (escenario 16)');
  assert.equal(datos.filtros.estado, 'Recibido');
  assert.match(p.text, /id="dd-tr-origen"[^>]*disabled/);
  assert.match(p.text, /<option value="Recibido" selected>Recibidos<\/option>/);

  const admin = await conSesion(ctx.app, 'admin');
  const pa = datosDe((await admin.get('/panel/traspasos')).text, 'dd-datos-traspasos');
  assert.equal(pa.esAdmin, true);
  assert.equal(pa.origenes.length, 4);

  const anonimo = await request(ctx.app).get('/panel/traspasos');
  assert.equal(anonimo.status, 401);
  assert.match(anonimo.text, /solo para el personal/);
});

test('página K6: filtros en la URL preseleccionados, primera página incrustada y sin botones de edición', async (t) => {
  const ctx = await crearAppDePrueba();
  t.after(ctx.limpiar);
  const encargado = await conSesion(ctx.app, 'encargado');
  await encargado.post('/api/v1/traspasos').send({ destino: HER_VAZ, sku: 'DD-1045', talla: 25, pares: 1 });
  const p = await encargado.get(`/panel/movimientos?sucursal=${HER_VAZ}&tipo=Traspaso`);
  assert.equal(p.status, 200);
  assert.match(p.text, /Movimientos y bitácora/);
  assert.match(p.text, /Solo lectura\./);
  const datos = datosDe(p.text, 'dd-datos-movimientos');
  assert.deepEqual(datos.filtros, { sucursal: String(HER_VAZ), empleado: '', tipo: 'Traspaso' });
  assert.equal(datos.movimientos.length, 1);
  assert.match(p.text, new RegExp(`<option value="${HER_VAZ}" selected>Her-Vaz</option>`));
  assert.match(p.text, /<option value="Traspaso" selected>Traspaso<\/option>/);
  assert.doesNotMatch(p.text, /Editar|Eliminar|data-dd-accion/);
  const vacia = datosDe((await encargado.get('/panel/movimientos?tipo=Venta')).text, 'dd-datos-movimientos');
  assert.equal(vacia.movimientos.length, 0);
});
