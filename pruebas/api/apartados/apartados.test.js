// API /api/v1/apartados* y páginas P4, P5 y K4 (agente 07). Escenarios 6, 7, 8 y 9 de la §15, pruebas por rol:
// vendedor no puede extender ni cancelar; un cliente no ve los apartados de otro; el personal solo ve sus sucursales.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { desbloquear } from '../../../src/dominio/reglas-negocio/clientes.js';
import { contar, crearAppDePrueba, datosDe, entrar } from './_app.js';

const HER_VAZ = 3;
const PEDIDO = { sku: 'DD-1110', sucursalId: HER_VAZ, talla: 30, pares: 1 };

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

async function crearCliente(app, usuario) {
  const agente = request.agent(app);
  const r = await agente.post('/api/v1/clientes').send({ nombre: 'Otra Clienta', usuario, telefono: '4181112233', contrasena: 'secreto1' });
  assert.equal(r.status, 201);
  return agente;
}

test('escenarios 6, 7 y 8 por API: apartar, duplicado, WhatsApp, confirmar, anticipo y entrega en el corte de caja', async (t) => {
  const ctx = await crearAppDePrueba({ whatsappGeneral: '4181112233' });
  t.after(ctx.limpiar);
  const { app, contenedor } = ctx;
  const cliente = await conSesion(app, 'cliente1');
  const antes = (await contenedor.repos.existencias.obtener('DD-1110', HER_VAZ, 30)).pares;

  // 6. Apartar y repetir
  const r1 = await cliente.post('/api/v1/apartados').send(PEDIDO);
  assert.equal(r1.status, 201);
  assert.equal(r1.body.duplicado, false);
  const folio = r1.body.apartado.folio;
  assert.equal(r1.body.apartado.estado, 'Registrada');
  assert.ok(!JSON.stringify(r1.body).includes('hashContrasena'));
  const r2 = await cliente.post('/api/v1/apartados').send(PEDIDO);
  assert.equal(r2.status, 200);
  assert.equal(r2.body.duplicado, true);
  assert.equal(r2.body.apartado.folio, folio);
  const w = await cliente.post(`/api/v1/apartados/${folio}/whatsapp`);
  assert.equal(w.status, 200);
  assert.equal(w.body.apartado.estado, 'WhatsApp abierto');
  assert.match(w.body.urlWhatsApp, /^https:\/\/wa\.me\/524181112233\?text=Hola%2C%20soy%20Clienta%20Uno%20\(cliente1\)/);
  const mis = await cliente.get('/api/v1/mis-apartados');
  assert.equal(mis.status, 200);
  assert.deepEqual(mis.body.apartados.map((a) => a.folio), [folio]);
  assert.deepEqual(mis.body.cliente, { bloqueado: false, motivoBloqueo: '' });

  // 7. Vendedor de Her-Vaz: confirma, anticipo < 10 % rechazado, luego el sugerido
  const vendedor = await conSesion(app, 'vendedor', HER_VAZ);
  const lista = await vendedor.get('/api/v1/apartados');
  assert.equal(lista.status, 200);
  const enLista = lista.body.apartados.find((a) => a.folio === folio);
  assert.deepEqual(enLista.acciones, ['confirmar', 'anticipo', 'entregar']);
  const c = await vendedor.post(`/api/v1/apartados/${folio}/confirmacion`).send({ idOperacion: randomUUID() });
  assert.equal(c.status, 200);
  assert.equal(c.body.apartado.estado, 'Confirmada');
  const bajo = await vendedor.post(`/api/v1/apartados/${folio}/anticipo`).send({ monto: 50, formaPago: 'Efectivo', idOperacion: randomUUID() });
  assert.equal(bajo.status, 400);
  assert.equal(bajo.body.error.campos.monto, 'El anticipo mínimo es $130 (10% del total).');
  const id = randomUUID();
  const ok = await vendedor.post(`/api/v1/apartados/${folio}/anticipo`).send({ monto: 195, formaPago: 'Efectivo', idOperacion: id });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.apartado.estado, 'Apartado');
  assert.equal(ok.body.anticipo.monto, 195);
  const repetido = await vendedor.post(`/api/v1/apartados/${folio}/anticipo`).send({ monto: 195, formaPago: 'Efectivo', idOperacion: id });
  assert.equal(repetido.status, 200);
  assert.equal(repetido.body.anticipo.id, ok.body.anticipo.id);
  assert.equal((await contenedor.repos.existencias.obtener('DD-1110', HER_VAZ, 30)).pares, antes - 1);
  const movs = (await contenedor.repos.movimientos.listar({ tipo: 'Salida' })).elementos;
  assert.ok(movs.some((m) => m.motivo === `Apartado ${folio}`));

  // 8. Entrega: cobra el saldo y aparece en el corte con el anticipo
  const e = await vendedor.post(`/api/v1/apartados/${folio}/entrega`).send({ formaPago: 'Tarjeta de crédito', idOperacion: randomUUID() });
  assert.equal(e.status, 200);
  assert.equal(e.body.apartado.estado, 'Recogido');
  assert.equal(e.body.venta.total, 1104);
  assert.equal(e.body.venta.origen, 'Apartado');
  assert.equal((await contenedor.repos.existencias.obtener('DD-1110', HER_VAZ, 30)).pares, antes - 1);
  const corte = await contenedor.repos.informes.corteDeCaja({});
  const texto = JSON.stringify(corte);
  assert.match(texto, /Anticipo/);
  assert.match(texto, /Tarjeta de crédito/);
  assert.match(texto, /1104/);
  assert.match(texto, /195/);
});

test('escenario 9 por API: vencer (simulación) dos confirmados bloquea; no puede apartar; desbloqueado puede', async (t) => {
  const ctx = await crearAppDePrueba();
  t.after(ctx.limpiar);
  const { app, contenedor } = ctx;
  const cliente = await conSesion(app, 'cliente1');
  const encargado = await conSesion(app, 'encargado', HER_VAZ);
  const a = (await cliente.post('/api/v1/apartados').send({ ...PEDIDO, talla: 28 })).body.apartado.folio;
  const b = (await cliente.post('/api/v1/apartados').send(PEDIDO)).body.apartado.folio;
  for (const f of [a, b]) assert.equal((await encargado.post(`/api/v1/apartados/${f}/confirmacion`).send({})).status, 200);
  const v1 = await encargado.post(`/api/v1/apartados/${a}/vencimiento-simulado`);
  assert.equal(v1.status, 200);
  assert.equal(v1.body.apartado.estado, 'Vencido');
  assert.equal(v1.body.cliente.bloqueado, false);
  const v2 = await encargado.post(`/api/v1/apartados/${b}/vencimiento-simulado`);
  assert.equal(v2.body.cliente.bloqueado, true);
  assert.equal(v2.body.cliente.motivoBloqueo, `2 apartados vencidos sin recoger (${a}, ${b})`);
  const bloqueado = await cliente.post('/api/v1/apartados').send(PEDIDO);
  assert.equal(bloqueado.status, 403);
  assert.equal(bloqueado.body.error.mensaje, 'Tu cuenta está bloqueada para apartar.');
  const mis = await cliente.get('/api/v1/mis-apartados');
  assert.equal(mis.body.cliente.bloqueado, true);

  // P4 y P5 muestran el bloqueo
  const p4 = await cliente.get('/apartar/DD-1110');
  assert.match(p4.text, /data-dd-guardia="bloqueado"/);
  assert.match(p4.text, /Tu cuenta está bloqueada para apartar/);
  assert.match(p4.text, /Motivo:<\/strong> 2 apartados vencidos sin recoger/);
  assert.match(p4.text, /Acude a una sucursal para que el administrador revise tu caso\./);
  const p5 = await cliente.get('/mis-apartados');
  assert.match(p5.text, /data-dd-alerta-bloqueo/);

  // Desbloqueo (6.7; el endpoint es de 09): vuelve a poder apartar
  const c = await contenedor.repos.clientes.obtener(4);
  await contenedor.repos.clientes.actualizar(4, desbloquear(c));
  const otra = await cliente.post('/api/v1/apartados').send(PEDIDO);
  assert.equal(otra.status, 201);
});

test('permisos por rol: vendedor no extiende ni cancela; cliente no ve lo de otro; personal solo sus sucursales', async (t) => {
  const ctx = await crearAppDePrueba();
  t.after(ctx.limpiar);
  const { app } = ctx;
  const anonimo = request(app);
  assert.equal((await anonimo.post('/api/v1/apartados').send(PEDIDO)).status, 401);
  assert.equal((await anonimo.get('/api/v1/mis-apartados')).status, 401);
  assert.equal((await anonimo.get('/api/v1/apartados')).status, 401);

  const cliente = await conSesion(app, 'cliente1');
  const folio = (await cliente.post('/api/v1/apartados').send(PEDIDO)).body.apartado.folio;
  const otro = await crearCliente(app, 'otra.clienta');
  assert.equal((await otro.post(`/api/v1/apartados/${folio}/whatsapp`)).status, 403);
  assert.deepEqual((await otro.get('/api/v1/mis-apartados')).body.apartados, []);
  assert.equal((await cliente.get('/api/v1/apartados')).status, 403);
  assert.equal((await cliente.post(`/api/v1/apartados/${folio}/confirmacion`).send({})).status, 403);

  const vendedor = await conSesion(app, 'vendedor', HER_VAZ);
  assert.equal((await vendedor.post('/api/v1/apartados').send(PEDIDO)).status, 403);
  const ext = await vendedor.post(`/api/v1/apartados/${folio}/extension`).send({});
  assert.equal(ext.status, 403);
  assert.equal(ext.body.error.tipo, 'sin_permiso');
  assert.equal((await vendedor.post(`/api/v1/apartados/${folio}/cancelacion`).send({})).status, 403);
  assert.equal((await vendedor.post(`/api/v1/apartados/${folio}/vencimiento-simulado`)).status, 403);

  const encargadoDD = await conSesion(app, 'encargado');
  assert.deepEqual((await encargadoDD.get('/api/v1/apartados')).body.apartados, []);
  assert.equal((await encargadoDD.post(`/api/v1/apartados/${folio}/confirmacion`).send({})).status, 403);
  const vendedorInge = await conSesion(app, 'vendedor');
  assert.deepEqual((await vendedorInge.get('/api/v1/apartados?estado=todos')).body.apartados, []);

  const admin = await conSesion(app, 'admin');
  assert.equal((await admin.get('/api/v1/apartados')).body.apartados.length, 1);
  const extAdmin = await admin.post(`/api/v1/apartados/${folio}/extension`).send({ idOperacion: randomUUID() });
  assert.equal(extAdmin.status, 200);
  const otraVez = await admin.post(`/api/v1/apartados/${folio}/extension`).send({});
  assert.equal(otraVez.status, 409);
  assert.equal(otraVez.body.error.mensaje, 'El plazo ya se extendió una vez.');
  const cancelado = await admin.post(`/api/v1/apartados/${folio}/cancelacion`).send({});
  assert.equal(cancelado.status, 200);
  const despues = await admin.post(`/api/v1/apartados/${folio}/confirmacion`).send({});
  assert.equal(despues.status, 409);
  assert.equal(despues.body.error.mensaje, 'Este apartado ya no admite esa acción (estado: Cancelado).');
  assert.equal((await admin.post('/api/v1/apartados/AP-999999/confirmacion').send({})).status, 404);
  assert.equal((await admin.post(`/api/v1/apartados/${folio}/anticipo`).send({ monto: 200, formaPago: 'Efectivo', idOperacion: 'no-es-uuid' })).status, 400);
});

test('errores de F4 en la API: modelo inexistente 404, sin existencia 409, más pares que la existencia 400', async (t) => {
  const ctx = await crearAppDePrueba();
  t.after(ctx.limpiar);
  const cliente = await conSesion(ctx.app, 'cliente1');
  const n = await cliente.post('/api/v1/apartados').send({ ...PEDIDO, sku: 'NO-EXISTE' });
  assert.equal(n.status, 404);
  assert.equal(n.body.error.mensaje, 'Elige primero un modelo.');
  const agotado = await cliente.post('/api/v1/apartados').send({ ...PEDIDO, sku: 'DD-1130' });
  assert.equal(agotado.status, 409);
  assert.equal(agotado.body.error.mensaje, 'Este modelo no tiene existencia disponible para apartar.');
  const muchos = await cliente.post('/api/v1/apartados').send({ ...PEDIDO, pares: 4 });
  assert.equal(muchos.status, 400);
  assert.equal(muchos.body.error.campos.pares, 'No hay existencia suficiente de esa talla en Her-Vaz.');
});

test('producción: la ruta "vencimiento-simulado" no existe (404) mientras las demás acciones siguen protegidas', async (t) => {
  // En producción la cookie es Secure (no viaja por HTTP en supertest): se prueba la ruta sin sesión.
  // Que no aparezca en `acciones` lo prueban los casos de uso (listarApartados con { produccion: true }).
  const ctx = await crearAppDePrueba({ produccion: true });
  t.after(ctx.limpiar);
  const anonimo = request(ctx.app);
  const r = await anonimo.post('/api/v1/apartados/AP-000001/vencimiento-simulado');
  assert.equal(r.status, 404);
  assert.equal(r.body.error.tipo, 'no_encontrado');
  assert.equal((await anonimo.post('/api/v1/apartados/AP-000001/confirmacion').send({})).status, 401);
  const dev = await crearAppDePrueba();
  t.after(dev.limpiar);
  assert.equal((await request(dev.app).post('/api/v1/apartados/AP-000001/vencimiento-simulado')).status, 401);
});
test('P4: guardias en orden (sin modelo, sin sesión, personal, sin existencia) y flujo de 3 pasos para el cliente', async (t) => {
  const ctx = await crearAppDePrueba();
  t.after(ctx.limpiar);
  const { app } = ctx;
  const anonimo = request(app);
  const sinModelo = await anonimo.get('/apartar/NO-EXISTE');
  assert.equal(sinModelo.status, 200);
  assert.match(sinModelo.text, /data-dd-guardia="sin-modelo"/);
  assert.match(sinModelo.text, /Elige primero un modelo\./);
  assert.match(sinModelo.text, /href="\/catalogo"/);
  assert.match((await anonimo.get('/apartar')).text, /data-dd-guardia="sin-modelo"/);

  const sinSesion = await anonimo.get('/apartar/DD-1110?suc=Her-Vaz&talla=30');
  assert.match(sinSesion.text, /data-dd-guardia="sin-sesion"/);
  assert.match(sinSesion.text, /Inicia sesión para apartar/);
  assert.match(sinSesion.text, /Puedes ver el catálogo sin cuenta; para apartar necesitas iniciar sesión\./);
  assert.match(sinSesion.text, /href="\/iniciar-sesion\?siguiente=%2Fapartar%2FDD-1110%3Fsuc%3DHer-Vaz%26talla%3D30"/);

  const vendedor = await conSesion(app, 'vendedor');
  const personal = await vendedor.get('/apartar/DD-1110');
  assert.match(personal.text, /Solo los clientes pueden apartar/);
  assert.match(personal.text, /action="\/cerrar-sesion"/);

  const cliente = await conSesion(app, 'cliente1');
  const agotado = await cliente.get('/apartar/DD-1130');
  assert.match(agotado.text, /data-dd-guardia="sin-existencia"/);
  assert.match(agotado.text, /Este modelo no tiene existencia disponible para apartar\./);

  const p4 = await cliente.get('/apartar/DD-1110?suc=her-vaz&talla=30');
  assert.equal(p4.status, 200);
  assert.doesNotMatch(p4.text, /data-dd-guardia/);
  assert.match(p4.text, /<ol class="dd-pasos" aria-label="Pasos para apartar">/);
  assert.match(p4.text, /aria-current="step"><span class="text-truncate">Producto/);
  assert.equal(contar(p4.text, 'data-dd-paso="'), 3);
  assert.match(p4.text, /Sucursal donde recogerlo/);
  assert.match(p4.text, /<option value="3" selected>Her-Vaz<\/option>/);
  assert.match(p4.text, /<option value="30" selected>Talla 30 \(3 pares\)<\/option>/);
  assert.match(p4.text, /El plazo es de 30 días \(hasta 60 si la sucursal lo autoriza\)/);
  assert.match(p4.text, /Abrir WhatsApp con el mensaje/);
  assert.match(p4.text, /href="\/mis-apartados"/);
  assert.match(p4.text, /src="\/js\/apartados\/apartar\.js"/);
  const datos = datosDe(p4.text, 'dd-datos-apartar');
  assert.equal(datos.sku, 'DD-1110');
  assert.deepEqual(datos.inicial, { sucursalId: 3, talla: 30, pares: 1 });
  assert.deepEqual(datos.sucursales.map((s) => s.nombre), ['Don David', 'El Inge', 'Her-Vaz']);
  assert.equal(datos.cliente.usuario, 'cliente1');
  assert.equal(contar(p4.text, '<h1'), 1);
});

test('P5 Mis apartados: sin sesión, vacío y lista con estado visible "Vencido" aunque la revisión no haya corrido', async (t) => {
  const ctx = await crearAppDePrueba();
  t.after(ctx.limpiar);
  const { app, contenedor } = ctx;
  const anonimo = await request(app).get('/mis-apartados');
  assert.equal(anonimo.status, 200);
  assert.match(anonimo.text, /Inicia sesión para ver tus apartados\./);
  assert.match(anonimo.text, /href="\/iniciar-sesion\?siguiente=%2Fmis-apartados"/);

  const cliente = await conSesion(app, 'cliente1');
  const vacio = await cliente.get('/mis-apartados');
  assert.match(vacio.text, /Aún no tienes solicitudes\./);
  assert.match(vacio.text, /Ver catálogo/);

  const folio = (await cliente.post('/api/v1/apartados').send({ ...PEDIDO, pares: 2 })).body.apartado.folio;
  const lista = await cliente.get('/mis-apartados');
  assert.match(lista.text, new RegExp(`data-dd-apartado="${folio}"`));
  assert.match(lista.text, /Talla 30 · 2 pares · Her-Vaz/);
  assert.match(lista.text, /Anticipo \$390 \(sugerido\) · Límite \d{2}\/\d{2}\/\d{4}/);
  assert.match(lista.text, /dd-insignia--neutro">Registrada/);

  // Fecha límite en el pasado sin revisión: la vista muestra "Vencido" (la revisión corre al leer).
  await contenedor.repos.apartados.actualizar(folio, { fechaLimite: '2020-01-01T00:00:00.000Z' });
  const vencido = await cliente.get('/mis-apartados');
  assert.match(vencido.text, /dd-insignia--peligro">Vencido/);
});

test('K4 panel: requiere personal, datos con acciones, filtros, nota al pie y modales F7/F8', async (t) => {
  const ctx = await crearAppDePrueba();
  t.after(ctx.limpiar);
  const { app } = ctx;
  const cliente = await conSesion(app, 'cliente1');
  const folio = (await cliente.post('/api/v1/apartados').send(PEDIDO)).body.apartado.folio;
  assert.equal((await cliente.get('/panel/apartados')).status, 401);
  assert.equal((await request(app).get('/panel/apartados')).status, 401);

  const admin = await conSesion(app, 'admin');
  const r = await admin.get('/panel/apartados?estado=todos&buscar=cliente1');
  assert.equal(r.status, 200);
  assert.match(r.text, /<title>Apartados · Zapatería Don David<\/title>/);
  assert.match(r.text, /El anticipo recibido separa el producto del inventario; al recogerlo se registra la venta \(saldo restante\)\./);
  assert.match(r.text, /Un apartado Confirmado o con anticipo que pasa su fecha límite cuenta como incumplimiento/);
  assert.match(r.text, /<option value="todos" selected>Todos<\/option>/);
  assert.match(r.text, /id="dd-modal-anticipo"/);
  assert.match(r.text, /Anticipo recibido \(\$\)/);
  assert.match(r.text, /id="dd-modal-entrega"/);
  assert.match(r.text, /Saldo a cobrar/);
  assert.match(r.text, /Cobrar saldo y entregar/);
  assert.match(r.text, /No hay solicitudes\./);
  assert.match(r.text, /src="\/js\/apartados\/panel\.js"/);
  const datos = datosDe(r.text, 'dd-datos-apartados');
  assert.deepEqual(datos.filtros, { estado: 'todos', buscar: 'cliente1' });
  assert.equal(datos.apartados[0].folio, folio);
  assert.deepEqual(datos.apartados[0].acciones, ['confirmar', 'anticipo', 'entregar', 'extender', 'cancelar', 'vencerSimulado']);

  const vendedor = await conSesion(app, 'vendedor');
  const rv = await vendedor.get('/panel/apartados');
  assert.equal(rv.status, 200);
  assert.deepEqual(datosDe(rv.text, 'dd-datos-apartados').apartados, []); // El Inge: no ve Her-Vaz
});
