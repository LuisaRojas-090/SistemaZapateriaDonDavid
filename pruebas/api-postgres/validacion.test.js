// Validación de los formularios F1–F12 contra la API en modo PostgreSQL (backend/10, "Qué revisa" 3).
// Valores límite (mín − 1, mín, máx, máx + 1), todos los errores de campo a la vez en `campos` y los textos
// exactos de la §10 de la especificación (los de "extensión" de mensajes.js se revisan solo por presencia).
import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { HAY_BASE, SUC, apartar, cerrarTodo, crearAppPg, esError, q1, randomUUID, sesion } from './_apoyo.js';

const M = {
  OBLIG: 'Este campo es obligatorio.',
  MIN: (n) => `Debe tener al menos ${n} caracteres.`,
  MAX: (n) => `Debe tener como máximo ${n} caracteres.`,
  AUT01: 'Usuario o contraseña incorrectos.',
  AUT03: 'Ese usuario ya existe. Elige otro.',
  AUT04: 'El usuario debe tener 3 o más letras o números, sin espacios.',
  AUT05: 'El teléfono debe tener 10 dígitos.',
  AUT06: 'La contraseña debe tener al menos 6 caracteres.',
  AUT07: 'Escribe tu nombre completo.',
  AUT08: 'Las contraseñas no coinciden.',
  AP04: (s) => `No hay existencia suficiente de esa talla en ${s}.`,
  PR01: 'Cada talla debe ser un número entre 18 y 35.',
  PR02: (t) => `La talla ${t} está repetida.`,
  PR03: (t) => `La talla ${t} no tiene pares en ninguna sucursal. Escribe la cantidad o quita la fila.`,
  PR04: 'Agrega al menos una talla con existencia.',
  PR05: 'Marca al menos una sucursal donde existe el producto.',
  PR06: (s) => `${s} está marcada pero no tiene pares. Escribe cantidades o desmárcala.`,
  PR07: 'El precio debe ser mayor a 0.',
  PR08: (t, s) => `La cantidad de la talla ${t} en ${s} no es válida.`,
  TR01: 'Elige la sucursal destino.',
  TR02: 'El destino debe ser distinto al origen.',
  TR03: 'Elige modelo y talla con existencia.',
  TR04: 'La cantidad debe ser al menos 1.',
  TR05: (n, s) => `Solo hay ${n} par(es) de esa talla en ${s}.`,
  SU01: 'Escribe el nombre de la sucursal.',
  SU02: 'Esa sucursal ya existe.',
  EM01: 'Escribe el nombre completo del empleado.',
  EM02: 'Elige la sucursal.',
  VE01: 'Agrega al menos un artículo al ticket.',
};
const x = (n, c = 'a') => c.repeat(n);
const mensajes = (error) => Object.values(error.campos);

/** 400 de validación con exactamente esos campos y esos textos; `mensaje` = el primero. */
function camposExactos(r, esperado) {
  const e = esError(r, 400, 'validacion');
  assert.deepEqual(e.campos, esperado);
  assert.ok(Object.values(esperado).includes(e.mensaje), `mensaje "${e.mensaje}" es uno de los de campo`);
  return e;
}

/** 400 con al menos esos campos (texto exacto si se da, presencia si es null). */
function incluyeCampos(r, esperado) {
  const e = esError(r, 400, 'validacion');
  for (const [campo, texto] of Object.entries(esperado)) {
    assert.ok(campo in e.campos, `falta campos.${campo}: ${JSON.stringify(e.campos)}`);
    if (texto !== null) assert.equal(e.campos[campo], texto, `campos.${campo}`);
  }
  return e;
}

const productoValido = (extra = {}) => ({
  sku: 'QA-2000', nombre: 'Modelo QA', marca: 'Yukon', categoria: 'Casual', genero: 'Unisex', material: '', precio: 999,
  descripcion: '', sucursales: [SUC.DON_DAVID], filas: [{ talla: 26, pares: { [SUC.DON_DAVID]: 2 } }], ...extra,
});

if (!HAY_BASE) {
  test.skip('Validación F1–F12 · postgres (falta DATABASE_URL_PRUEBAS)');
} else {
  let app;
  after(cerrarTodo);

  describe('Validación F1–F12 · postgres', { concurrency: 1 }, () => {
    test('app real', async () => {
      ({ app } = await crearAppPg());
    });

    test('F1 Iniciar sesión: obligatorios a la vez, 3–30 y 1–72, límites válidos llegan a M-AUT-01', async () => {
      const api = request(app);
      camposExactos(await api.post('/api/v1/sesion').send({}), { usuario: M.OBLIG, contrasena: M.OBLIG });
      camposExactos(await api.post('/api/v1/sesion').send({ usuario: 'ab', contrasena: x(73) }), { usuario: M.MIN(3), contrasena: M.MAX(72) });
      camposExactos(await api.post('/api/v1/sesion').send({ usuario: x(31), contrasena: 'x' }), { usuario: M.MAX(30) });
      // Límites válidos: pasan la validación y responden M-AUT-01 (401).
      esError(await api.post('/api/v1/sesion').send({ usuario: 'abc', contrasena: 'x' }), 401, 'no_autenticado', M.AUT01);
      esError(await api.post('/api/v1/sesion').send({ usuario: x(30, 'b'), contrasena: x(72) }), 401, 'no_autenticado', M.AUT01);
      // Se recorta y pasa a minúsculas: "  ADMIN " entra como admin.
      assert.equal((await api.post('/api/v1/sesion').send({ usuario: '  ADMIN ', contrasena: 'semilla' })).status, 200);
      // JSON mal formado → 400 validacion.
      esError(await api.post('/api/v1/sesion').set('Content-Type', 'application/json').send('{"usuario":'), 400, 'validacion');
    });

    test('F2 Crear cuenta: los 4 errores a la vez con M-AUT-04…07, límites y duplicado M-AUT-03', async () => {
      const api = request(app);
      camposExactos(await api.post('/api/v1/clientes').send({}), { nombre: M.OBLIG, usuario: M.OBLIG, telefono: M.OBLIG, contrasena: M.OBLIG });
      camposExactos(await api.post('/api/v1/clientes').send({ nombre: 'A1', usuario: 'a b', telefono: '123', contrasena: '12345' }), {
        nombre: M.AUT07, usuario: M.AUT04, telefono: M.AUT05, contrasena: M.AUT06,
      });
      camposExactos(await api.post('/api/v1/clientes').send({ nombre: x(81), usuario: x(31), telefono: '41812345678', contrasena: x(73) }), {
        nombre: M.MAX(80), usuario: M.MAX(30), telefono: M.AUT05, contrasena: M.MAX(72),
      });
      // Límites válidos: nombre 3 y 80, usuario 3 y 30, teléfono con guiones, contraseña 6 y 72.
      const r1 = await request.agent(app).post('/api/v1/clientes').send({ nombre: 'Ana', usuario: 'ana', telefono: '418-123-4567', contrasena: x(6) });
      assert.equal(r1.status, 201, JSON.stringify(r1.body));
      assert.equal(await q1("SELECT telefono FROM usuarios WHERE usuario = 'ana'"), '4181234567');
      const r2 = await request.agent(app).post('/api/v1/clientes').send({ nombre: `Ana ${x(76)}`, usuario: x(30, 'z'), telefono: '418 123 4567', contrasena: x(72) });
      assert.equal(r2.status, 201, JSON.stringify(r2.body));
      // Único entre personal y clientes, sin distinguir mayúsculas.
      const dup = esError(await request(app).post('/api/v1/clientes').send({ nombre: 'Otro Admin', usuario: 'ADMIN', telefono: '4181234567', contrasena: 'secreta' }), 409, 'conflicto');
      assert.equal(dup.campos.usuario, M.AUT03);
    });

    test('F3 Cambiar contraseña: obligatorios, actual incorrecta (M-AUT-01), mínimo y no coinciden', async () => {
      const cli = await sesion(app, 'cliente');
      camposExactos(await cli.put('/api/v1/sesion/contrasena').send({}), { actual: M.OBLIG, nueva: M.OBLIG, confirmacion: M.OBLIG });
      const e = esError(await cli.put('/api/v1/sesion/contrasena').send({ actual: 'mala', nueva: 'nueva12', confirmacion: 'nueva12' }), 400, 'validacion');
      assert.equal(e.campos.actual, M.AUT01);
      incluyeCampos(await cli.put('/api/v1/sesion/contrasena').send({ actual: 'semilla', nueva: '12345', confirmacion: '1234' }), { nueva: M.AUT06, confirmacion: null });
      incluyeCampos(await cli.put('/api/v1/sesion/contrasena').send({ actual: 'semilla', nueva: 'nueva12', confirmacion: 'nueva13' }), { confirmacion: M.AUT08 });
      incluyeCampos(await cli.put('/api/v1/sesion/contrasena').send({ actual: 'semilla', nueva: x(73), confirmacion: x(73) }), { nueva: M.MAX(72) });
    });

    test('F4 Apartar: obligatorios a la vez, pares 1–5 enteros, M-AP-04 si excede la existencia', async () => {
      const cli = await sesion(app, 'cliente');
      const e = esError(await cli.post('/api/v1/apartados').send({ sku: 'DD-1110' }), 400, 'validacion');
      assert.ok(Object.keys(e.campos).length >= 2, `varios errores a la vez: ${JSON.stringify(e.campos)}`);
      assert.ok(mensajes(e).every((m) => m === M.OBLIG), JSON.stringify(e.campos));
      for (const p of [0, 6, 2.5, 'abc']) {
        const r = esError(await cli.post('/api/v1/apartados').send({ sku: 'DD-1110', sucursalId: SUC.EL_INGE, talla: 27, pares: p }), 400, 'validacion');
        assert.ok(r.campos.pares, `pares=${p}: ${JSON.stringify(r.campos)}`);
      }
      // Her-Vaz talla 30 tiene 3 pares: 4 → M-AP-04 en campos.pares.
      const e4 = esError(await cli.post('/api/v1/apartados').send({ sku: 'DD-1110', sucursalId: SUC.HER_VAZ, talla: 30, pares: 4 }), 400, 'validacion');
      assert.equal(e4.campos.pares, M.AP04('Her-Vaz'));
      // Límite válido: 3 de 3, y 5 en El Inge talla 29 (8 pares).
      assert.equal((await cli.post('/api/v1/apartados').send({ sku: 'DD-1110', sucursalId: SUC.HER_VAZ, talla: 30, pares: 3 })).status, 201);
      assert.equal((await cli.post('/api/v1/apartados').send({ sku: 'DD-1110', sucursalId: SUC.EL_INGE, talla: 29, pares: 5 })).status, 201);
      // Sucursal inactiva → no se puede apartar ahí.
      const rc = await cli.post('/api/v1/apartados').send({ sku: 'DD-1110', sucursalId: SUC.CERRADA, talla: 27, pares: 1 });
      assert.ok([400, 404, 409].includes(rc.status), `sucursal inactiva: ${rc.status}`);
      esError(rc, rc.status);
    });

    test('F5 Producto: obligatorios a la vez y límites de cada campo', async () => {
      const admin = await sesion(app, 'admin');
      incluyeCampos(await admin.post('/api/v1/productos').send({}), {
        sku: M.OBLIG, nombre: M.OBLIG, marca: M.OBLIG, categoria: M.OBLIG, genero: M.OBLIG, precio: M.OBLIG, sucursales: M.PR05,
      });
      incluyeCampos(await admin.post('/api/v1/productos').send(productoValido({ sku: 'AB', nombre: 'Ab', marca: 'Y', material: 'Pi', precio: 0, descripcion: x(501) })), {
        sku: M.MIN(3), nombre: M.MIN(3), marca: M.MIN(2), material: M.MIN(3), precio: M.PR07, descripcion: M.MAX(500),
      });
      incluyeCampos(await admin.post('/api/v1/productos').send(productoValido({ sku: x(21, 'A'), nombre: x(61), marca: x(41), material: x(41) })), {
        sku: M.MAX(20), nombre: M.MAX(60), marca: M.MAX(40), material: M.MAX(40),
      });
      incluyeCampos(await admin.post('/api/v1/productos').send(productoValido({ sku: 'DD 10!', categoria: 'Sandalia', genero: 'Niño', precio: 100000 })), {
        sku: null, categoria: null, genero: null, precio: null,
      });
      incluyeCampos(await admin.post('/api/v1/productos').send(productoValido({ precio: 10.999 })), { precio: null });
      // Límites válidos: sku 3 y 20 (minúsculas → mayúsculas), precio 1 y 99999, descripción 500.
      const ok1 = await admin.post('/api/v1/productos').send(productoValido({ sku: 'q-1', precio: 1, descripcion: x(500) }));
      assert.equal(ok1.status, 201, JSON.stringify(ok1.body));
      assert.equal(ok1.body.producto.sku, 'Q-1');
      assert.equal((await admin.post('/api/v1/productos').send(productoValido({ sku: x(20, 'B'), precio: 99999 }))).status, 201);
    });

    test('F5 Producto: matriz de tallas y pares (M-PR-01…06, 08)', async () => {
      const admin = await sesion(app, 'admin');
      const enviar = (extra) => admin.post('/api/v1/productos').send(productoValido(extra));
      const conMensaje = async (extra, texto) => {
        const e = esError(await enviar(extra), 400, 'validacion');
        assert.ok(mensajes(e).includes(texto), `se esperaba "${texto}" en ${JSON.stringify(e.campos)}`);
      };
      await conMensaje({ filas: [{ talla: 17, pares: { 1: 1 } }] }, M.PR01);
      await conMensaje({ filas: [{ talla: 36, pares: { 1: 1 } }] }, M.PR01);
      await conMensaje({ filas: [{ talla: 26, pares: { 1: 1 } }, { talla: 26, pares: { 1: 2 } }] }, M.PR02(26));
      await conMensaje({ filas: [{ talla: 26, pares: { 1: 1 } }, { talla: 27, pares: {} }] }, M.PR03(27));
      await conMensaje({ filas: [] }, M.PR04);
      await conMensaje({ sucursales: [] }, M.PR05);
      await conMensaje({ sucursales: [1, 3], filas: [{ talla: 26, pares: { 1: 2 } }] }, M.PR06('Her-Vaz'));
      await conMensaje({ filas: [{ talla: 26, pares: { 1: -1 } }, { talla: 27, pares: { 1: 1 } }] }, M.PR08(26, 'Don David'));
      await conMensaje({ filas: [{ talla: 26, pares: { 1: 1000 } }] }, M.PR08(26, 'Don David'));
      // Límites válidos: tallas 18 y 35, pares 999.
      assert.equal((await enviar({ sku: 'QA-LIM', filas: [{ talla: 18, pares: { 1: 999 } }, { talla: 35, pares: { 1: 1 } }] })).status, 201);
      // Todos los errores a la vez: campo simple + matriz.
      const e = esError(await enviar({ nombre: '', filas: [{ talla: 17, pares: { 1: 1 } }] }), 400, 'validacion');
      assert.equal(e.campos.nombre, M.OBLIG);
      assert.ok(mensajes(e).includes(M.PR01));
    });

    test('F6 Filtros del catálogo: valores inválidos se ignoran (sin 400) y mínimo > máximo se intercambian', async () => {
      const api = request(app);
      const base = await api.get('/api/v1/catalogo/productos');
      assert.equal(base.status, 200);
      const raro = await api.get(`/api/v1/catalogo/productos?min=abc&max=-5&tal=99&suc=999&pagina=0&ord=otro&cat=Nada&buscar=${x(61)}`);
      assert.equal(raro.status, 200, JSON.stringify(raro.body).slice(0, 200));
      const a = await api.get('/api/v1/catalogo/productos?min=1300&max=700');
      const b = await api.get('/api/v1/catalogo/productos?min=700&max=1300');
      assert.equal(a.status, 200);
      assert.deepEqual(a.body.productos.map((p) => p.sku), b.body.productos.map((p) => p.sku));
      assert.ok(b.body.productos.length > 0);
      assert.ok(b.body.productos.every((p) => p.precio >= 700 && p.precio <= 1300));
    });

    test('F7 Anticipo: mínimo 10 % (M-AP-03), máximo el total, 2 decimales, forma de pago', async () => {
      const cli = await sesion(app, 'cliente');
      const ap = await apartar(cli, { sucursalId: SUC.EL_INGE, talla: 26 }); // total 1299 → mínimo 130
      const vend = await sesion(app, 'vendedor');
      assert.equal((await vend.post(`/api/v1/apartados/${ap.folio}/confirmacion`).send({})).status, 200);
      const ant = (d) => vend.post(`/api/v1/apartados/${ap.folio}/anticipo`).send({ formaPago: 'Efectivo', idOperacion: randomUUID(), ...d });
      incluyeCampos(await ant({ monto: undefined, formaPago: '' }), { monto: M.OBLIG });
      const e1 = incluyeCampos(await ant({ monto: 129.99 }), { monto: null });
      assert.match(e1.campos.monto, /^El anticipo mínimo es \$130(\.00)? \(10% del total\)\.$/);
      incluyeCampos(await ant({ monto: 1299.01 }), { monto: null });
      incluyeCampos(await ant({ monto: 150.555 }), { monto: null });
      incluyeCampos(await ant({ monto: 'mucho' }), { monto: null });
      incluyeCampos(await ant({ monto: 200, formaPago: 'Bitcoin' }), { formaPago: null });
      assert.equal(await q1('SELECT estado::text FROM apartados WHERE folio = $1', [ap.folio]), 'Confirmada');
      // Límite válido: exactamente el mínimo.
      const ok = await ant({ monto: 130 });
      assert.equal(ok.status, 200, JSON.stringify(ok.body));
      assert.equal(ok.body.apartado.anticipoPagado, 130);
    });

    test('F8 Entrega: forma de pago obligatoria y de la lista', async () => {
      const cli = await sesion(app, 'cliente');
      const ap = await apartar(cli, { sucursalId: SUC.EL_INGE, talla: 28 });
      const vend = await sesion(app, 'vendedor');
      assert.equal((await vend.post(`/api/v1/apartados/${ap.folio}/confirmacion`).send({})).status, 200);
      assert.equal((await vend.post(`/api/v1/apartados/${ap.folio}/anticipo`).send({ monto: 200, formaPago: 'Efectivo', idOperacion: randomUUID() })).status, 200);
      incluyeCampos(await vend.post(`/api/v1/apartados/${ap.folio}/entrega`).send({ formaPago: '', idOperacion: randomUUID() }), { formaPago: M.OBLIG });
      incluyeCampos(await vend.post(`/api/v1/apartados/${ap.folio}/entrega`).send({ formaPago: 'Vales', idOperacion: randomUUID() }), { formaPago: null });
      assert.equal(await q1('SELECT estado::text FROM apartados WHERE folio = $1', [ap.folio]), 'Apartado');
    });

    test('F9 Traspaso: M-TR-01…05, nota 0–120, destino inactivo', async () => {
      const vend = await sesion(app, 'vendedor'); // El Inge
      const enviar = (d) => vend.post('/api/v1/traspasos').send({ sku: 'DD-1110', talla: 27, pares: 1, destino: SUC.HER_VAZ, ...d });
      const e0 = esError(await vend.post('/api/v1/traspasos').send({}), 400, 'validacion');
      assert.equal(e0.campos.destino, M.TR01);
      assert.equal(e0.campos.sku, M.TR03);
      assert.ok(Object.keys(e0.campos).length >= 2);
      incluyeCampos(await enviar({ destino: SUC.EL_INGE }), { destino: M.TR02 });
      incluyeCampos(await enviar({ pares: 0 }), { pares: M.TR04 });
      incluyeCampos(await enviar({ pares: 7 }), { pares: M.TR05(6, 'El Inge') });
      incluyeCampos(await enviar({ nota: x(121) }), { nota: M.MAX(120) });
      const inactiva = esError(await enviar({ destino: SUC.CERRADA }), 400, 'validacion');
      assert.ok(inactiva.campos.destino, JSON.stringify(inactiva.campos));
      // Talla sin existencia en el origen: M-TR-03 (en `sku` o en `talla`, el mensaje habla de los dos).
      const et = esError(await enviar({ talla: 31 }), 400, 'validacion');
      assert.ok(mensajes(et).includes(M.TR03), JSON.stringify(et.campos));
      // Límites válidos: los 6 pares que hay y nota de 120.
      const ok = await enviar({ pares: 6, nota: x(120) });
      assert.equal(ok.status, 201, JSON.stringify(ok.body));
    });

    test('F10 Sucursal: M-SU-01, 2–60, WhatsApp de 10 dígitos, duplicado sin mayúsculas ni espacios (M-SU-02)', async () => {
      const admin = await sesion(app, 'admin');
      camposExactos(await admin.post('/api/v1/sucursales').send({}), { nombre: M.SU01 });
      camposExactos(await admin.post('/api/v1/sucursales').send({ nombre: 'A', whatsapp: '123' }), { nombre: M.SU01, whatsapp: M.AUT05 });
      camposExactos(await admin.post('/api/v1/sucursales').send({ nombre: x(61) }), { nombre: M.MAX(60) });
      const dup = esError(await admin.post('/api/v1/sucursales').send({ nombre: '  don   DAVID ' }), 409, 'conflicto');
      assert.equal(dup.campos.nombre, M.SU02);
      assert.equal((await admin.post('/api/v1/sucursales').send({ nombre: 'AB' })).status, 201);
      assert.equal((await admin.post('/api/v1/sucursales').send({ nombre: x(60, 'S'), whatsapp: '418 123 4567' })).status, 201);
      incluyeCampos(await admin.patch(`/api/v1/sucursales/${SUC.EL_INGE}`).send({ whatsapp: '12' }), { whatsapp: M.AUT05 });
    });

    test('F11 Empleado: obligatorios a la vez (M-EM-01, M-EM-02), usuario M-AUT-04, sucursal inactiva, duplicado', async () => {
      const admin = await sesion(app, 'admin');
      const e = esError(await admin.post('/api/v1/empleados').send({}), 400, 'validacion');
      assert.ok(e.campos.nombre && e.campos.usuario && e.campos.sucursal, JSON.stringify(e.campos));
      assert.ok([M.OBLIG, M.EM01].includes(e.campos.nombre));
      assert.ok([M.OBLIG, M.EM02].includes(e.campos.sucursal));
      incluyeCampos(await admin.post('/api/v1/empleados').send({ nombre: 'Al', usuario: 'a b', rol: 'vendedor', sucursal: SUC.CERRADA }), {
        nombre: null, usuario: M.AUT04, sucursal: M.EM02,
      });
      incluyeCampos(await admin.post('/api/v1/empleados').send({ nombre: x(81), usuario: x(31), rol: 'gerente', sucursal: SUC.EL_INGE }), {
        nombre: M.MAX(80), usuario: M.MAX(30), rol: null,
      });
      const dup = esError(await admin.post('/api/v1/empleados').send({ nombre: 'Clienta Repetida', usuario: 'cliente1', rol: 'vendedor', sucursal: SUC.EL_INGE }), 409, 'conflicto');
      assert.equal(dup.campos.usuario, M.AUT03);
      const ok = await admin.post('/api/v1/empleados').send({ nombre: 'Ana', usuario: 'ana.emp', sucursal: SUC.EL_INGE });
      assert.equal(ok.status, 201, JSON.stringify(ok.body));
      assert.equal(ok.body.empleado.rol, 'vendedor', 'Vendedor es el predeterminado');
      assert.match(ok.body.contrasenaTemporal, /^[A-Za-z0-9]{8}$/);
    });

    test('F12 Filtros de movimientos y periodo: valores inválidos no rompen (sin 500)', async () => {
      const admin = await sesion(app, 'admin');
      const r = await admin.get('/api/v1/movimientos?tipo=Inventado&sucursal=abc&empleado=xyz&pagina=-1');
      assert.ok(r.status === 200 || r.status === 400, `${r.status}`);
      if (r.status === 400) esError(r, 400, 'validacion');
      for (const periodo of ['hoy', '7', '30', 'todo']) {
        assert.equal((await admin.get(`/api/v1/informes/reporte?periodo=${periodo}`)).status, 200, periodo);
      }
      const p = await admin.get('/api/v1/informes/reporte?periodo=365');
      assert.ok(p.status === 200 || p.status === 400, `${p.status}`);
      if (p.status === 400) esError(p, 400, 'validacion');
    });

    test('F13 Venta (extensión): M-VE-01 sin partidas, idOperacion obligatorio, pares enteros > 0', async () => {
      const vend = await sesion(app, 'vendedor');
      const e = esError(await vend.post('/api/v1/ventas').send({ sucursalId: SUC.EL_INGE, formaPago: 'Efectivo', partidas: [], idOperacion: randomUUID() }), 400, 'validacion');
      assert.ok(mensajes(e).includes(M.VE01) || e.mensaje === M.VE01, JSON.stringify(e));
      for (const p of [0, -1, 1.5]) {
        esError(await vend.post('/api/v1/ventas').send({ sucursalId: SUC.EL_INGE, formaPago: 'Efectivo', partidas: [{ sku: 'DD-1110', talla: 27, pares: p }], idOperacion: randomUUID() }), 400, 'validacion');
      }
      esError(await vend.post('/api/v1/ventas').send({ sucursalId: SUC.EL_INGE, formaPago: 'Efectivo', partidas: [{ sku: 'DD-1110', talla: 27, pares: 1 }], idOperacion: 'no-es-uuid' }), 400, 'validacion');
      assert.equal(await q1('SELECT count(*)::int FROM ventas'), 0);
    });
  });
}
