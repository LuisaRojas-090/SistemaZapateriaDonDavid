// Escenarios ★ de la §15 a nivel de API en modo PostgreSQL (backend/10, "Qué revisa" 4): 1, 2, 6–15 y 19.
// Cada escenario empieza con la base reiniciada y revisa el resultado también con SQL directo.
import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { HAY_BASE, SUC, apartar, cerrarTodo, crearAppPg, esError, pares, q, q1, randomUUID, reiniciar, sesion, venta } from './_apoyo.js';

const hoyMx = () => new Date();

if (!HAY_BASE) {
  test.skip('Escenarios ★ · postgres (falta DATABASE_URL_PRUEBAS)');
} else {
  after(cerrarTodo);

  describe('Escenarios ★ de la §15 · postgres', { concurrency: 1 }, () => {
    test('★1 cada rol llega a su pantalla inicial; con contraseña temporal debe cambiarla primero', async () => {
      const { app } = await crearAppPg();
      const inicial = { admin: '/panel/informes', encargado: '/panel/informes', vendedor: '/panel/punto-de-venta', cliente1: '/catalogo' };
      for (const [usuario, ruta] of Object.entries(inicial)) {
        const r = await request(app).post('/api/v1/sesion').send({ usuario, contrasena: 'semilla' });
        assert.equal(r.status, 200);
        assert.equal(r.body.redireccion, ruta, usuario);
        assert.equal(r.body.debeCambiarContrasena, false);
        assert.equal(r.body.usuario.hashContrasena, undefined);
      }
      // Página inicial real del formulario HTML.
      const f = await request(app).post('/iniciar-sesion').type('form').send({ usuario: 'vendedor', contrasena: 'semilla' });
      assert.equal(f.status, 303);
      assert.equal(f.headers.location, '/panel/punto-de-venta');

      await reiniciar({ temporales: true });
      const ag = request.agent(app);
      const r = await ag.post('/api/v1/sesion').send({ usuario: 'encargado', contrasena: 'semilla' });
      assert.equal(r.body.redireccion, '/cambiar-contrasena');
      assert.equal(r.body.debeCambiarContrasena, true);
      const bloqueada = await ag.get('/api/v1/productos');
      assert.ok([401, 403].includes(bloqueada.status), `con temporal: ${bloqueada.status}`);
      esError(bloqueada, bloqueada.status);
      const c = await ag.put('/api/v1/sesion/contrasena').send({ actual: 'semilla', nueva: 'nueva123', confirmacion: 'nueva123' });
      assert.equal(c.status, 200);
      assert.equal(c.body.redireccion, '/panel/informes');
      assert.equal((await ag.get('/api/v1/productos')).status, 200);
      assert.equal(await q1("SELECT contrasena_temporal FROM usuarios WHERE usuario = 'encargado'"), false);
    });

    test('★2 cinco intentos fallidos desde la misma IP en 15 min → M-AUT-02', async () => {
      const { app } = await crearAppPg();
      for (let i = 0; i < 5; i += 1) assert.equal((await request(app).post('/api/v1/sesion').send({ usuario: 'admin', contrasena: 'x' })).status, 401);
      esError(await request(app).post('/api/v1/sesion').send({ usuario: 'admin', contrasena: 'semilla' }), 429, 'demasiadas_peticiones', 'Demasiados intentos. Espera 15 minutos e inténtalo de nuevo.');
      assert.ok(await q1('SELECT count(*)::int FROM limites_intentos') >= 1, 'el contador vive en PostgreSQL');
    });

    test('★6 apartar DD-1110 talla 30 en Her-Vaz; repetir → "Ya tenías esta solicitud"; WhatsApp cambia el estado', async () => {
      const { app } = await crearAppPg();
      const cli = await sesion(app, 'cliente');
      const r1 = await cli.post('/api/v1/apartados').send({ sku: 'DD-1110', sucursalId: SUC.HER_VAZ, talla: 30, pares: 1 });
      assert.equal(r1.status, 201);
      assert.equal(r1.body.duplicado, false);
      const ap = r1.body.apartado;
      assert.match(ap.folio, /^AP-\d{6}$/);
      assert.equal(ap.estado, 'Registrada');
      assert.equal(ap.total, 1299);
      assert.equal(ap.anticipoSugerido, 195);
      assert.equal(Math.round((new Date(ap.fechaLimite) - new Date(ap.fechaSolicitud)) / 864e5), 30);
      assert.equal(await pares('DD-1110', SUC.HER_VAZ, 30), 3, 'registrar no separa pares');
      const r2 = await cli.post('/api/v1/apartados').send({ sku: 'DD-1110', sucursalId: SUC.HER_VAZ, talla: 30, pares: 1 });
      assert.equal(r2.status, 200);
      assert.equal(r2.body.duplicado, true);
      assert.equal(r2.body.apartado.folio, ap.folio);
      assert.equal(await q1('SELECT count(*)::int FROM apartados'), 1);
      const w = await cli.post(`/api/v1/apartados/${ap.folio}/whatsapp`).send({});
      assert.equal(w.status, 200);
      assert.equal(w.body.apartado.estado, 'WhatsApp abierto');
      assert.match(w.body.urlWhatsApp, /^https:\/\/wa\.me\/52\d{10}\?text=/);
      assert.equal(await q1('SELECT estado::text FROM apartados WHERE folio = $1', [ap.folio]), 'WhatsApp abierto');
      // Sigue siendo duplicado en "WhatsApp abierto".
      assert.equal((await cli.post('/api/v1/apartados').send({ sku: 'DD-1110', sucursalId: SUC.HER_VAZ, talla: 30, pares: 1 })).body.duplicado, true);
    });

    test('★7 y ★8 el vendedor de esa sucursal confirma, anticipo < 10 % rechazado, el sugerido separa; la entrega cobra el saldo y sale en el corte', async () => {
      const { app } = await crearAppPg();
      const cli = await sesion(app, 'cliente');
      const ap = await apartar(cli, { sucursalId: SUC.HER_VAZ, talla: 30 });
      const vend = await sesion(app, 'vendedor', { sucursal: SUC.HER_VAZ });
      const c = await vend.post(`/api/v1/apartados/${ap.folio}/confirmacion`).send({});
      assert.equal(c.status, 200);
      assert.equal(c.body.apartado.estado, 'Confirmada');
      const bajo = esError(await vend.post(`/api/v1/apartados/${ap.folio}/anticipo`).send({ monto: 129, formaPago: 'Efectivo', idOperacion: randomUUID() }), 400, 'validacion');
      assert.match(bajo.campos.monto, /^El anticipo mínimo es \$130/);
      assert.equal(await pares('DD-1110', SUC.HER_VAZ, 30), 3);
      const a = await vend.post(`/api/v1/apartados/${ap.folio}/anticipo`).send({ monto: ap.anticipoSugerido, formaPago: 'Transferencia', idOperacion: randomUUID() });
      assert.equal(a.status, 200, JSON.stringify(a.body));
      assert.equal(a.body.apartado.estado, 'Apartado');
      assert.equal(await pares('DD-1110', SUC.HER_VAZ, 30), 2, 'la existencia baja');
      const salida = await q("SELECT tipo::text, pares, motivo FROM movimientos WHERE tipo = 'Salida' AND motivo = $1", [`Apartado ${ap.folio}`]);
      assert.equal(salida.length, 1);
      assert.ok((await q1("SELECT count(*)::int FROM movimientos WHERE tipo = 'Apartado' AND motivo LIKE $1", [`Recibió anticipo de $195 del apartado ${ap.folio}%`])) === 1);
      // ★8
      const e = await vend.post(`/api/v1/apartados/${ap.folio}/entrega`).send({ formaPago: 'Efectivo', idOperacion: randomUUID() });
      assert.equal(e.status, 200, JSON.stringify(e.body));
      assert.equal(e.body.apartado.estado, 'Recogido');
      assert.equal(e.body.venta.origen, 'Apartado');
      assert.equal(e.body.venta.total, 1299 - 195);
      assert.equal(await pares('DD-1110', SUC.HER_VAZ, 30), 2, 'no descuenta dos veces');
      const enc = await sesion(app, 'admin');
      const corte = (await enc.get('/api/v1/informes/resumen')).body.corteDeCaja;
      const fila = (concepto, forma) => corte.filas.find((f) => f.sucursalId === SUC.HER_VAZ && f.concepto === concepto && f.formaPago === forma);
      assert.equal(fila('Anticipo', 'Transferencia')?.total, 195);
      assert.equal(fila('Venta', 'Efectivo')?.total, 1104);
      assert.equal(corte.totalGeneral, 1299);
    });

    test('★9 vencer dos apartados confirmados bloquea al cliente; no puede apartar; el admin lo desbloquea', async () => {
      const { app } = await crearAppPg();
      const cli = await sesion(app, 'cliente');
      const enc = await sesion(app, 'encargado'); // Don David
      const folios = [];
      for (const talla of [27, 28]) {
        const ap = await apartar(cli, { sucursalId: SUC.DON_DAVID, talla });
        assert.equal((await enc.post(`/api/v1/apartados/${ap.folio}/confirmacion`).send({})).status, 200);
        folios.push(ap.folio);
      }
      const v1 = await enc.post(`/api/v1/apartados/${folios[0]}/vencimiento-simulado`).send({});
      assert.equal(v1.status, 200);
      assert.equal(v1.body.apartado.estado, 'Vencido');
      assert.equal(v1.body.cliente.bloqueado, false);
      const v2 = await enc.post(`/api/v1/apartados/${folios[1]}/vencimiento-simulado`).send({});
      assert.equal(v2.body.cliente.bloqueado, true);
      assert.equal(v2.body.cliente.motivoBloqueo, `2 apartados vencidos sin recoger (${folios[0]}, ${folios[1]})`);
      esError(await cli.post('/api/v1/apartados').send({ sku: 'DD-1110', sucursalId: SUC.HER_VAZ, talla: 30, pares: 1 }), 403, 'sin_permiso', 'Tu cuenta está bloqueada para apartar.');
      assert.equal((await cli.get('/api/v1/mis-apartados')).body.cliente.bloqueado, true);
      const admin = await sesion(app, 'admin');
      const d = await admin.post('/api/v1/clientes/cliente1/desbloqueo').send({});
      assert.equal(d.status, 200);
      assert.equal(d.body.cliente.bloqueado, false);
      assert.equal(d.body.cliente.incumplimientos.length, 2, 'el historial se conserva');
      assert.equal((await cli.post('/api/v1/apartados').send({ sku: 'DD-1110', sucursalId: SUC.HER_VAZ, talla: 30, pares: 1 })).status, 201);
    });

    test('★10 alta en Don David y Her-Vaz con tallas distintas; catálogo solo con esas; desmarcar Her-Vaz da de baja con movimiento', async () => {
      const { app } = await crearAppPg();
      const admin = await sesion(app, 'admin');
      const alta = await admin.post('/api/v1/productos').send({
        sku: 'DD-2001', nombre: 'Bota Escenario Diez', marca: 'Yukon', categoria: 'Vaquera', genero: 'Caballero', material: 'Piel', precio: 1500,
        sucursales: [SUC.DON_DAVID, SUC.HER_VAZ],
        filas: [{ talla: 26, pares: { [SUC.DON_DAVID]: 2 } }, { talla: 28, pares: { [SUC.HER_VAZ]: 3 } }],
      });
      assert.equal(alta.status, 201, JSON.stringify(alta.body));
      const det = await request(app).get('/api/v1/catalogo/productos/DD-2001');
      assert.deepEqual(det.body.producto.sucursales.map((s) => s.nombre).sort(), ['Don David', 'Her-Vaz']);
      assert.equal(await q1("SELECT count(*)::int FROM movimientos WHERE sku = 'DD-2001' AND tipo = 'Entrada' AND motivo = 'Alta / entrada de mercancía'"), 2);
      const ed = await admin.put('/api/v1/productos/DD-2001').send({
        nombre: 'Bota Escenario Diez', marca: 'Yukon', categoria: 'Vaquera', genero: 'Caballero', material: 'Piel', precio: 1500,
        sucursales: [SUC.DON_DAVID], filas: [{ talla: 26, pares: { [SUC.DON_DAVID]: 2 } }],
      });
      assert.equal(ed.status, 200, JSON.stringify(ed.body));
      assert.equal(await pares('DD-2001', SUC.HER_VAZ, 28), 0);
      assert.equal(await q1("SELECT count(*)::int FROM movimientos WHERE sku = 'DD-2001' AND tipo = 'Salida' AND motivo = 'Baja en sucursal (desde edición)'"), 1);
      const det2 = await request(app).get('/api/v1/catalogo/productos/DD-2001');
      assert.deepEqual(det2.body.producto.sucursales.map((s) => s.nombre), ['Don David']);
    });

    test('★11 el encargado solo da de alta en su sucursal de trabajo y no puede subir fotos', async () => {
      const { app } = await crearAppPg();
      const enc = await sesion(app, 'encargado');
      const base = { nombre: 'Modelo Once', marca: 'Yukon', categoria: 'Casual', genero: 'Dama', precio: 700 };
      assert.equal((await enc.post('/api/v1/productos').send({ ...base, sku: 'DD-2011', sucursales: [SUC.DON_DAVID], filas: [{ talla: 24, pares: { 1: 2 } }] })).status, 201);
      esError(await enc.post('/api/v1/productos').send({ ...base, sku: 'DD-2012', sucursales: [SUC.HER_VAZ], filas: [{ talla: 24, pares: { 3: 2 } }] }), 403, 'sin_permiso');
      // Cambia "Trabajando en" a El Inge: ahora solo El Inge.
      assert.equal((await enc.put('/api/v1/sesion/sucursal-trabajo').send({ sucursalId: SUC.EL_INGE })).status, 200);
      esError(await enc.post('/api/v1/productos').send({ ...base, sku: 'DD-2013', sucursales: [SUC.DON_DAVID], filas: [{ talla: 24, pares: { 1: 2 } }] }), 403, 'sin_permiso');
      assert.equal((await enc.post('/api/v1/productos').send({ ...base, sku: 'DD-2013', sucursales: [SUC.EL_INGE], filas: [{ talla: 24, pares: { 2: 2 } }] })).status, 201);
      const inv = await enc.get('/api/v1/productos');
      assert.deepEqual(inv.body.sucursales.map((s) => s.id), [SUC.EL_INGE]);
      const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
      esError(await enc.put('/api/v1/productos/DD-2011/fotos/0').attach('foto', png, { filename: 'a.png', contentType: 'image/png' }), 403, 'sin_permiso');
      const pagina = await enc.get('/panel/inventario/nuevo');
      if (pagina.status === 200) assert.doesNotMatch(pagina.text, /Imagen principal/, 'sin bloque de fotos');
    });

    test('★12 venta de 2 modelos: descuenta, folio consecutivo, aparece en informes y movimientos', async () => {
      const { app } = await crearAppPg();
      const vend = await sesion(app, 'vendedor');
      const partidas = [{ sku: 'DD-1110', talla: 27, pares: 2 }, { sku: 'DD-1140', talla: 26, pares: 1 }];
      const r1 = await vend.post('/api/v1/ventas').send(venta({ partidas }));
      assert.equal(r1.status, 201, JSON.stringify(r1.body));
      assert.equal(r1.body.venta.folio, 'V-000001');
      assert.equal(r1.body.venta.total, 2 * 1299 + 1250);
      assert.equal(r1.body.venta.origen, 'Mostrador');
      assert.equal(await pares('DD-1110', SUC.EL_INGE, 27), 4);
      assert.equal(await pares('DD-1140', SUC.EL_INGE, 26), 6);
      const r2 = await vend.post('/api/v1/ventas').send(venta());
      assert.equal(r2.body.venta.folio, 'V-000002');
      const movs = await vend.get('/api/v1/movimientos?tipo=Venta');
      assert.equal(movs.body.movimientos.filter((m) => m.motivo === 'Venta en mostrador').length, 3, 'uno por partida');
      const admin = await sesion(app, 'admin');
      const res = await admin.get('/api/v1/informes/resumen');
      assert.equal(res.body.indicadores.dineroVendidoHoy, 2 * 1299 + 1250 + 1299);
      assert.ok(res.body.ventasHoy.some((v) => v.folio === 'V-000001' && v.sku === 'DD-1140'));
      const rep = await admin.get('/api/v1/informes/reporte?periodo=hoy');
      assert.equal(rep.body.totales.tickets, 2);
      assert.equal(rep.body.totales.pares, 4);
      assert.ok(hoyMx());
    });

    test('★13 dos ventas simultáneas por el último par: una se aplica, la otra recibe M-VE-02; sin negativos', async () => {
      const { app } = await crearAppPg();
      const otra = await crearAppPg({ reiniciarBase: false }); // segunda instancia del servidor
      const a = await sesion(app, 'vendedor', { sucursal: SUC.HER_VAZ });
      const b = await sesion(otra.app, 'admin');
      // Her-Vaz DD-1120 talla 26 tiene 2 pares: se vende 1 y quedan dos cajas por el último.
      assert.equal((await a.post('/api/v1/ventas').send(venta({ sucursalId: SUC.HER_VAZ, partidas: [{ sku: 'DD-1120', talla: 26, pares: 1 }] }))).status, 201);
      const p = { sucursalId: SUC.HER_VAZ, partidas: [{ sku: 'DD-1120', talla: 26, pares: 1 }] };
      const [r1, r2] = await Promise.all([a.post('/api/v1/ventas').send(venta(p)), b.post('/api/v1/ventas').send(venta(p))]);
      const codigos = [r1.status, r2.status].sort();
      assert.deepEqual(codigos, [201, 409]);
      const perdedora = r1.status === 409 ? r1 : r2;
      const err = esError(perdedora, 409, 'conflicto');
      assert.equal(err.mensaje, 'Ya no hay existencia suficiente de Bota Cincelada con Girasoles talla 26.');
      assert.equal(await pares('DD-1120', SUC.HER_VAZ, 26), 0);
      assert.equal(await q1('SELECT count(*)::int FROM ventas'), 2);
      assert.equal(await q1('SELECT count(*)::int FROM existencias WHERE pares < 0'), 0);
    });

    test('★14 traspaso Don David → Her-Vaz; El Inge no lo recibe; Her-Vaz lo recibe y suma; otro cancelado regresa', async () => {
      const { app } = await crearAppPg();
      const enc = await sesion(app, 'encargado'); // Don David
      const t = await enc.post('/api/v1/traspasos').send({ destino: SUC.HER_VAZ, sku: 'DD-1110', talla: 28, pares: 2 });
      assert.equal(t.status, 201, JSON.stringify(t.body));
      const folio = t.body.traspaso.folio;
      assert.match(folio, /^T-\d{6}$/);
      assert.equal(t.body.traspaso.estado, 'En tránsito');
      assert.equal(await pares('DD-1110', SUC.DON_DAVID, 28), 4);
      const vInge = await sesion(app, 'vendedor');
      esError(await vInge.post(`/api/v1/traspasos/${folio}/recepcion`).send({}), 403, 'sin_permiso');
      const vHer = await sesion(app, 'vendedor', { sucursal: SUC.HER_VAZ });
      const rec = await vHer.post(`/api/v1/traspasos/${folio}/recepcion`).send({});
      assert.equal(rec.status, 200);
      assert.equal(rec.body.traspaso.estado, 'Recibido');
      assert.equal(await pares('DD-1110', SUC.HER_VAZ, 28), 10);
      esError(await vHer.post(`/api/v1/traspasos/${folio}/recepcion`).send({}), 409, 'conflicto');
      const t2 = await enc.post('/api/v1/traspasos').send({ destino: SUC.HER_VAZ, sku: 'DD-1110', talla: 27, pares: 1 });
      assert.equal(await pares('DD-1110', SUC.DON_DAVID, 27), 4);
      const can = await enc.post(`/api/v1/traspasos/${t2.body.traspaso.folio}/cancelacion`).send({});
      assert.equal(can.status, 200);
      assert.equal(can.body.traspaso.estado, 'Cancelado');
      assert.equal(await pares('DD-1110', SUC.DON_DAVID, 27), 5);
      const motivos = (await q("SELECT motivo FROM movimientos WHERE tipo = 'Traspaso' ORDER BY id")).map((m) => m.motivo);
      assert.deepEqual(motivos.map((m) => m.split(':')[0]), [`Envío ${folio}`, `Recepción ${folio}`, `Envío ${t2.body.traspaso.folio}`, `Cancelación ${t2.body.traspaso.folio}`]);
    });

    test('★15 el vendedor abre /panel/inventario → 403 Acceso denegado; POST /api/v1/productos → 403', async () => {
      const { app } = await crearAppPg();
      const vend = await sesion(app, 'vendedor');
      const p = await vend.get('/panel/inventario');
      assert.equal(p.status, 403);
      assert.match(p.text, /Acceso denegado/);
      esError(await vend.post('/api/v1/productos').send({ sku: 'X-1' }), 403, 'sin_permiso', 'No tienes permiso para realizar esta acción.');
    });

    test('★19 venta sin conexión: se sincroniza una sola vez aunque se reenvíe; sin existencia queda en conflicto', async () => {
      const { app } = await crearAppPg();
      const vend = await sesion(app, 'vendedor');
      const op = (talla, pares = 1) => ({
        idOperacion: randomUUID(), tipo: 'venta', creadaEn: new Date().toISOString(), usuario: 'vendedor', sucursalId: SUC.EL_INGE, folio: 'V-PEND-1',
        datos: { sucursalId: SUC.EL_INGE, formaPago: 'Efectivo', partidas: [{ sku: 'DD-1110', talla, pares }] },
      });
      const lote = { operaciones: [op(27), op(29, 99)] };
      const r1 = await vend.post('/api/v1/sincronizacion').send(lote);
      assert.equal(r1.status, 200);
      assert.equal(r1.body[0].resultado, 'aplicada');
      assert.match(r1.body[0].folio, /^V-\d{6}$/);
      assert.equal(r1.body[1].resultado, 'rechazada');
      assert.equal(r1.body[1].error.tipo, 'conflicto');
      assert.match(r1.body[1].error.mensaje, /^Ya no hay existencia suficiente de Bota Roper Piel Miel talla 29\.$/);
      const [s1, s2] = await Promise.all([vend.post('/api/v1/sincronizacion').send(lote), vend.post('/api/v1/sincronizacion').send(lote)]);
      assert.deepEqual(s1.body, r1.body);
      assert.deepEqual(s2.body, r1.body);
      assert.equal(await q1('SELECT count(*)::int FROM ventas'), 1);
      assert.equal(await pares('DD-1110', SUC.EL_INGE, 27), 5);
      assert.equal(await q1('SELECT count(*)::int FROM operaciones'), 2);
    });
  });
}
