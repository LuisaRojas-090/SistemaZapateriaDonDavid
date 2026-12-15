// Peticiones manipuladas en modo PostgreSQL (backend/10, "Qué revisa" 2): lo que la interfaz no deja hacer, pero
// alguien puede mandar a mano. El servidor debe rechazarlo (403) o ignorar el dato manipulado, sin cambiar la base.
import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { HAY_BASE, SUC, apartar, cerrarTodo, crearAppPg, esError, pares, q, q1, randomUUID, sesion, venta } from './_apoyo.js';

if (!HAY_BASE) {
  test.skip('Peticiones manipuladas · postgres (falta DATABASE_URL_PRUEBAS)');
} else {
  after(cerrarTodo);

  describe('Peticiones manipuladas · postgres', { concurrency: 1 }, () => {
    test('encargado que envía otra sucursal: alta, edición y baja no tocan sucursales ajenas', async () => {
      const { app } = await crearAppPg();
      const enc = await sesion(app, 'encargado'); // trabaja en Don David
      const alta = await enc.post('/api/v1/productos').send({
        sku: 'QA-0100', nombre: 'Modelo QA', marca: 'Yukon', categoria: 'Casual', genero: 'Unisex', precio: 500,
        sucursales: [SUC.HER_VAZ], filas: [{ talla: 26, pares: { [SUC.HER_VAZ]: 3 } }],
      });
      esError(alta, 403, 'sin_permiso');
      assert.equal(await q1("SELECT count(*)::int FROM productos WHERE sku = 'QA-0100'"), 0);

      // Edición con filas de El Inge y Her-Vaz: solo se aplica Don David (las ajenas no cambian).
      const antesInge = await pares('DD-1045', SUC.EL_INGE, 27);
      const ed = await enc.put('/api/v1/productos/DD-1045').send({
        nombre: 'Mocasín Piel Clásico', marca: 'Yukon', categoria: 'Casual', genero: 'Caballero', precio: 899,
        sucursales: [SUC.DON_DAVID, SUC.EL_INGE], filas: [{ talla: 27, pares: { [SUC.DON_DAVID]: 1, [SUC.EL_INGE]: 99 } }],
      });
      assert.ok([200, 403].includes(ed.status), `edición: ${ed.status}`);
      if (ed.status === 403) esError(ed, 403, 'sin_permiso');
      assert.equal(await pares('DD-1045', SUC.EL_INGE, 27), antesInge, 'El Inge no cambia');

      // Baja: solo pone en 0 Don David.
      const antesHer = await pares('DD-1045', SUC.HER_VAZ, 25);
      assert.equal((await enc.delete('/api/v1/productos/DD-1045/existencias')).status, 200);
      assert.equal(await pares('DD-1045', SUC.HER_VAZ, 25), antesHer);
      assert.equal(await q1("SELECT coalesce(sum(pares),0)::int FROM existencias WHERE sku='DD-1045' AND sucursal_id=1"), 0);
    });

    test('vendedor que pide productos y vende en otra sucursal → 403 sin descontar', async () => {
      const { app } = await crearAppPg();
      const vend = await sesion(app, 'vendedor'); // El Inge
      esError(await vend.get(`/api/v1/punto-de-venta/productos?sucursal=${SUC.DON_DAVID}`), 403, 'sin_permiso');
      const antes = await pares('DD-1110', SUC.DON_DAVID, 27);
      esError(await vend.post('/api/v1/ventas').send(venta({ sucursalId: SUC.DON_DAVID })), 403, 'sin_permiso');
      assert.equal(await pares('DD-1110', SUC.DON_DAVID, 27), antes);
      assert.equal(await q1('SELECT count(*)::int FROM ventas'), 0);
      // Movimientos y traspasos son de lectura para todos; las ventas no.
      esError(await vend.get('/api/v1/ventas'), 403, 'sin_permiso');
    });

    test('vendedor que cambia "Trabajando en" a una sucursal inactiva o inexistente → 400', async () => {
      const { app } = await crearAppPg();
      const vend = await sesion(app, 'vendedor');
      const e1 = esError(await vend.put('/api/v1/sesion/sucursal-trabajo').send({ sucursalId: SUC.CERRADA }), 400, 'validacion');
      assert.ok(e1.campos.sucursalId);
      esError(await vend.put('/api/v1/sesion/sucursal-trabajo').send({ sucursalId: 999 }), 400, 'validacion');
      esError(await vend.put('/api/v1/sesion/sucursal-trabajo').send({ sucursalId: "1 OR 1=1" }), 400, 'validacion');
    });

    test('vendedor/encargado sobre apartados de otra sucursal → 403', async () => {
      const { app } = await crearAppPg();
      const cli = await sesion(app, 'cliente');
      const ap = await apartar(cli, { sucursalId: SUC.HER_VAZ, talla: 28 });
      const vend = await sesion(app, 'vendedor');
      const enc = await sesion(app, 'encargado');
      esError(await vend.post(`/api/v1/apartados/${ap.folio}/confirmacion`).send({}), 403, 'sin_permiso');
      esError(await enc.post(`/api/v1/apartados/${ap.folio}/confirmacion`).send({}), 403, 'sin_permiso');
      esError(await enc.post(`/api/v1/apartados/${ap.folio}/vencimiento-simulado`).send({}), 403, 'sin_permiso');
      esError(await enc.post(`/api/v1/apartados/${ap.folio}/cancelacion`).send({}), 403, 'sin_permiso');
      assert.equal(await q1('SELECT estado::text FROM apartados WHERE folio = $1', [ap.folio]), 'Registrada');
      // La lista del personal solo trae su sucursal.
      const lista = await vend.get('/api/v1/apartados?estado=todos');
      assert.equal(lista.status, 200);
      assert.ok(lista.body.apartados.every((a) => a.sucursalId === SUC.EL_INGE));
    });

    test('cliente que actúa sobre el apartado de otro → 403; no ve apartados ajenos', async () => {
      const { app } = await crearAppPg();
      const cli1 = await sesion(app, 'cliente');
      const ap = await apartar(cli1, { sucursalId: SUC.HER_VAZ, talla: 30 });
      const otro = (await import('supertest')).default.agent(app);
      const alta = await otro.post('/api/v1/clientes').send({ nombre: 'Otra Clienta', usuario: 'otra.clienta', telefono: '4181112233', contrasena: 'secreta1' });
      assert.equal(alta.status, 201);
      esError(await otro.post(`/api/v1/apartados/${ap.folio}/whatsapp`).send({}), 403, 'sin_permiso');
      assert.equal(await q1('SELECT estado::text FROM apartados WHERE folio = $1', [ap.folio]), 'Registrada');
      const mis = await otro.get('/api/v1/mis-apartados');
      assert.equal(mis.status, 200);
      assert.equal(mis.body.apartados.length, 0);
      // Un cliente tampoco puede confirmar ni recibir anticipos.
      esError(await otro.post(`/api/v1/apartados/${ap.folio}/confirmacion`).send({}), 403, 'sin_permiso');
      esError(await cli1.post(`/api/v1/apartados/${ap.folio}/confirmacion`).send({}), 403, 'sin_permiso');
    });

    test('precios enviados por el navegador se ignoran (venta, apartado, anticipo, entrega)', async () => {
      const { app } = await crearAppPg();
      const vend = await sesion(app, 'vendedor');
      const r = await vend.post('/api/v1/ventas').send({
        ...venta({ partidas: [{ sku: 'DD-1110', talla: 27, pares: 2, precio: 1, precioUnitario: 1, subtotal: 2 }] }),
        total: 2, precio: 1,
      });
      assert.equal(r.status, 201, JSON.stringify(r.body));
      assert.equal(r.body.venta.total, 2598);
      assert.equal(r.body.venta.partidas[0].precioUnitario, 1299);
      assert.equal(await q1('SELECT total_centavos::int FROM ventas WHERE folio = $1', [r.body.venta.folio]), 259800);

      const cli = await sesion(app, 'cliente');
      const ap = await cli.post('/api/v1/apartados').send({ sku: 'DD-1110', sucursalId: SUC.EL_INGE, talla: 28, pares: 1, total: 1, precio: 1, anticipoSugerido: 0, estado: 'Recogido', clienteId: 1 });
      assert.equal(ap.status, 201, JSON.stringify(ap.body));
      assert.equal(ap.body.apartado.total, 1299);
      assert.equal(ap.body.apartado.estado, 'Registrada');
      assert.equal(await q1('SELECT cliente_id::int FROM apartados WHERE folio = $1', [ap.body.apartado.folio]), 4);

      const folio = ap.body.apartado.folio;
      assert.equal((await vend.post(`/api/v1/apartados/${folio}/confirmacion`).send({})).status, 200);
      const ant = await vend.post(`/api/v1/apartados/${folio}/anticipo`).send({ monto: 200, formaPago: 'Efectivo', idOperacion: randomUUID(), total: 200, saldo: 0 });
      assert.equal(ant.status, 200, JSON.stringify(ant.body));
      assert.equal(ant.body.apartado.total, 1299);
      const ent = await vend.post(`/api/v1/apartados/${folio}/entrega`).send({ formaPago: 'Efectivo', idOperacion: randomUUID(), saldo: 1, monto: 1, total: 1 });
      assert.equal(ent.status, 200, JSON.stringify(ent.body));
      assert.equal(ent.body.venta.total, 1099, 'se cobra el saldo real (1299 − 200)');
    });

    test('encargado/vendedor que mandan otro origen en el traspaso: no sale de la sucursal ajena', async () => {
      const { app } = await crearAppPg();
      const vend = await sesion(app, 'vendedor'); // El Inge
      const antesHer = await pares('DD-1110', SUC.HER_VAZ, 28);
      const r = await vend.post('/api/v1/traspasos').send({ origen: SUC.HER_VAZ, destino: SUC.DON_DAVID, sku: 'DD-1110', talla: 28, pares: 1 });
      if (r.status === 201) assert.equal(r.body.traspaso.origenId, SUC.EL_INGE, 'el origen se fija en su sucursal');
      else esError(r, r.status, undefined);
      assert.equal(await pares('DD-1110', SUC.HER_VAZ, 28), antesHer, 'Her-Vaz no cambia');
    });

    test('recepción y cancelación de traspasos ajenos → 403 (escenario 14)', async () => {
      const { app } = await crearAppPg();
      const admin = await sesion(app, 'admin');
      const t = await admin.post('/api/v1/traspasos').send({ origen: SUC.DON_DAVID, destino: SUC.HER_VAZ, sku: 'DD-1110', talla: 27, pares: 1 });
      assert.equal(t.status, 201);
      const folio = t.body.traspaso.folio;
      const vend = await sesion(app, 'vendedor'); // El Inge: ni origen ni destino
      esError(await vend.post(`/api/v1/traspasos/${folio}/recepcion`).send({}), 403, 'sin_permiso');
      esError(await vend.post(`/api/v1/traspasos/${folio}/cancelacion`).send({}), 403, 'sin_permiso');
      const enc = await sesion(app, 'encargado'); // Don David: origen, no destino
      esError(await enc.post(`/api/v1/traspasos/${folio}/recepcion`).send({}), 403, 'sin_permiso');
      assert.equal(await q1('SELECT estado::text FROM traspasos WHERE folio = $1', [folio]), 'En tránsito');
    });

    test('encargado que filtra ventas, inventario e informes de otra sucursal solo ve la suya', async () => {
      const { app } = await crearAppPg();
      const admin = await sesion(app, 'admin');
      assert.equal((await admin.post('/api/v1/ventas').send(venta({ sucursalId: SUC.EL_INGE }))).status, 201);
      const enc = await sesion(app, 'encargado');
      const v = await enc.get(`/api/v1/ventas?sucursal=${SUC.EL_INGE}`);
      assert.ok([200, 403].includes(v.status));
      if (v.status === 200) assert.equal(v.body.ventas.length, 0, 'no ve las ventas de El Inge');
      const inv = await enc.get('/api/v1/productos');
      assert.equal(inv.status, 200);
      assert.ok(inv.body.productos.every((p) => p.existencias.every((e) => e.sucursalId === SUC.DON_DAVID)));
      const res = await enc.get('/api/v1/informes/resumen');
      assert.equal(res.status, 200);
      assert.equal(res.body.indicadores.dineroVendidoHoy, 0);
    });

    test('el personal no puede escalar privilegios (empleados, sucursales, contraseñas, desbloqueo)', async () => {
      const { app } = await crearAppPg();
      const enc = await sesion(app, 'encargado');
      esError(await enc.post('/api/v1/empleados').send({ nombre: 'Jefe Falso', usuario: 'jefe', rol: 'admin', sucursal: 1 }), 403, 'sin_permiso');
      esError(await enc.post('/api/v1/usuarios/admin/contrasena-temporal').send({}), 403, 'sin_permiso');
      esError(await enc.patch(`/api/v1/sucursales/${SUC.DON_DAVID}`).send({ activa: false }), 403, 'sin_permiso');
      const admin = await sesion(app, 'admin');
      // Ni el admin puede crear otro admin por la API (F11: Vendedor o Encargado).
      const r = await admin.post('/api/v1/empleados').send({ nombre: 'Otro Admin', usuario: 'otro.admin', rol: 'admin', sucursal: 1 });
      esError(r, 400, 'validacion');
      assert.equal(await q1("SELECT count(*)::int FROM usuarios WHERE rol = 'admin'"), 1);
      // El cliente no se registra como personal aunque mande el rol.
      const reg = await (await import('supertest')).default.agent(app).post('/api/v1/clientes').send({ nombre: 'Colado Uno', usuario: 'colado', telefono: '4181112233', contrasena: 'secreta1', rol: 'admin', sucursalId: 1 });
      assert.equal(reg.status, 201);
      assert.deepEqual(await q("SELECT rol::text, sucursal_id FROM usuarios WHERE usuario = 'colado'"), [{ rol: 'cliente', sucursal_id: null }]);
    });
  });
}
