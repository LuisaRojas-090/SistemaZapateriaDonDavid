// API y página del Inventario (agente 08): permisos por rol, alta/suma/edición/baja con cuerpos tal como los
// manda el navegador (textos), fotos multipart solo admin, K2 con `?nuevo=1&suc=` y escenarios 10 y 11.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { crearAppDePrueba, datosDe, entrar } from './_app.js';

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1]);

const ALTA = {
  sku: 'dd-3000',
  nombre: 'Bota API Multisucursal',
  marca: 'Yukon',
  categoria: 'Vaquera',
  genero: 'Caballero',
  material: '',
  precio: '1450.50',
  descripcion: '',
  sucursales: [1, 3],
  filas: [
    { talla: '26', pares: { 1: '2', 3: '' } },
    { talla: '28', pares: { 1: '', 3: '5' } },
  ],
};

test('permisos: sin sesión 401; vendedor y cliente 403 en todos los endpoints; encargado sin fotos', async (t) => {
  const ctx = await crearAppDePrueba();
  t.after(ctx.limpiar);
  const anonimo = request(ctx.app);
  assert.equal((await anonimo.get('/api/v1/productos')).status, 401);
  for (const usuario of ['vendedor', 'cliente1']) {
    const a = await entrar(ctx.app, usuario);
    assert.equal((await a.get('/api/v1/productos')).status, 403, usuario);
    assert.equal((await a.post('/api/v1/productos').send(ALTA)).status, 403, usuario);
    assert.equal((await a.put('/api/v1/productos/DD-1110').send(ALTA)).status, 403, usuario);
    assert.equal((await a.delete('/api/v1/productos/DD-1110/existencias')).status, 403, usuario);
    assert.equal((await a.delete('/api/v1/productos/DD-1110/fotos/0')).status, 403, usuario);
  }
  const enc = await entrar(ctx.app, 'encargado');
  const f = await enc.put('/api/v1/productos/DD-1110/fotos/0').attach('foto', JPEG, { filename: 'a.jpg', contentType: 'image/jpeg' });
  assert.equal(f.status, 403);
  assert.equal(f.body.error.tipo, 'sin_permiso');
  const v = await (await entrar(ctx.app, 'vendedor')).get('/panel/inventario');
  assert.equal(v.status, 403);
});

test('escenario 10 por API: alta en 2 sucursales, aparece en el catálogo solo con ellas; edición desmarca una', async (t) => {
  const ctx = await crearAppDePrueba();
  t.after(ctx.limpiar);
  const admin = await entrar(ctx.app, 'admin');
  const r = await admin.post('/api/v1/productos').send(ALTA);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal(r.body.sumado, false);
  assert.deepEqual(r.body.producto.existencias.map((e) => [e.nombre, e.pares, e.tallas]), [
    ['Don David', 2, [{ talla: 26, pares: 2 }, { talla: 28, pares: 0 }]],
    ['Her-Vaz', 5, [{ talla: 26, pares: 0 }, { talla: 28, pares: 5 }]],
  ].map(([n, p, ts]) => [n, p, ts.filter((x) => x.pares > 0)]));
  const cat = await request(ctx.app).get('/api/v1/catalogo/productos/DD-3000');
  assert.equal(cat.status, 200);
  assert.deepEqual(cat.body.producto.sucursales.map((s) => s.nombre), ['Don David', 'Her-Vaz']);

  const dup = await admin.post('/api/v1/productos').send(ALTA);
  assert.equal(dup.status, 409);
  assert.equal(dup.body.error.mensaje, 'El SKU DD-3000 ya existe (Bota API Multisucursal). Los pares que escribiste se SUMARÁN a sus existencias actuales. ¿Continuar?');
  assert.equal(dup.body.error.campos.sku, dup.body.error.mensaje);
  const suma = await admin.post('/api/v1/productos').send({ ...ALTA, confirmarSuma: true });
  assert.equal(suma.status, 200);
  assert.equal(suma.body.sumado, true);
  assert.equal(suma.body.producto.existencias.find((e) => e.nombre === 'Her-Vaz').pares, 10);

  const ed = await admin.put('/api/v1/productos/dd-3000').send({ ...ALTA, sku: undefined, nombre: 'Bota API Editada', sucursales: [1], filas: [{ talla: '26', pares: { 1: '7' } }] });
  assert.equal(ed.status, 200, JSON.stringify(ed.body));
  assert.equal(ed.body.producto.nombre, 'Bota API Editada');
  assert.deepEqual(ed.body.producto.existencias.map((e) => [e.nombre, e.pares]), [['Don David', 7]]);
  const cat2 = await request(ctx.app).get('/api/v1/catalogo/productos/DD-3000');
  assert.deepEqual(cat2.body.producto.sucursales.map((s) => s.nombre), ['Don David']);

  const lista = await admin.get('/api/v1/productos?buscar=dd-3000');
  assert.equal(lista.status, 200);
  assert.deepEqual(lista.body.productos.map((p) => p.sku), ['DD-3000']);
  assert.equal(lista.body.indicadores.pares, 7);
  assert.equal(lista.headers['cache-control'], 'no-store');

  const baja = await admin.delete('/api/v1/productos/DD-3000/existencias');
  assert.equal(baja.status, 200);
  assert.deepEqual(baja.body.producto.existencias, []);
  assert.equal((await admin.delete('/api/v1/productos/NO-EXISTE/existencias')).status, 404);
  assert.equal((await admin.put('/api/v1/productos/NO-EXISTE').send(ALTA)).status, 404);
});

test('escenario 11 por API: encargado solo en Don David (403 si manipula), errores F5 400 con todos los de la matriz', async (t) => {
  const ctx = await crearAppDePrueba();
  t.after(ctx.limpiar);
  const enc = await entrar(ctx.app, 'encargado');
  const otra = await enc.post('/api/v1/productos').send(ALTA);
  assert.equal(otra.status, 403);
  assert.equal(otra.body.error.tipo, 'sin_permiso');
  const ok = await enc.post('/api/v1/productos').send({ ...ALTA, sucursales: [1], filas: [{ talla: '26', pares: { 1: '3' } }] });
  assert.equal(ok.status, 201);
  assert.deepEqual(ok.body.producto.existencias.map((e) => e.nombre), ['Don David']);
  const lista = await enc.get('/api/v1/productos');
  assert.deepEqual(lista.body.sucursales.map((s) => s.nombre), ['Don David']);
  assert.ok(lista.body.productos.every((p) => p.existencias.every((e) => e.nombre === 'Don David')));

  const mal = await enc.post('/api/v1/productos').send({ ...ALTA, sku: 'x', precio: '0', sucursales: [1], filas: [{ talla: '40', pares: { 1: '' } }, { talla: '25', pares: { 1: 'abc' } }] });
  assert.equal(mal.status, 400);
  assert.equal(mal.body.error.tipo, 'validacion');
  assert.ok(mal.body.error.campos.sku);
  assert.ok(mal.body.error.campos.precio);
  assert.match(mal.body.error.campos.existencias, /entre 18 y 35/);
  assert.match(mal.body.error.campos.existencias, /talla 25 en Don David no es válida/);
});

test('fotos por API: admin sube (multipart, campo foto), reemplaza y quita; tipo falso → 400 M-PR-09; ranura 7 → 404', async (t) => {
  const ctx = await crearAppDePrueba();
  t.after(ctx.limpiar);
  const admin = await entrar(ctx.app, 'admin');
  const subir = (ranura, contenido, tipo = 'image/jpeg') => admin.put(`/api/v1/productos/DD-1110/fotos/${ranura}`).attach('foto', contenido, { filename: 'f.jpg', contentType: tipo });
  const r = await subir(2, JPEG);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.match(r.body.fotos[2], /^\/fotos\/DD-1110-2-.+\.jpg$/);
  const servida = await request(ctx.app).get(r.body.fotos[2]);
  assert.equal(servida.status, 200);
  const falso = await subir(2, Buffer.from('<svg></svg>'), 'image/jpeg');
  assert.equal(falso.status, 400);
  assert.equal(falso.body.error.campos.foto, 'La imagen debe ser JPEG, PNG o WebP de hasta 2 MB.');
  const grande = await subir(1, Buffer.concat([JPEG, Buffer.alloc(5 * 1024 * 1024)]));
  assert.equal(grande.status, 400);
  assert.equal((await subir(7, JPEG)).status, 404);
  assert.equal((await admin.put('/api/v1/productos/DD-1110/fotos/1')).status, 400, 'sin archivo');
  const q = await admin.delete('/api/v1/productos/DD-1110/fotos/2');
  assert.equal(q.status, 200);
  assert.equal(q.body.fotos[2], null);
  assert.equal((await request(ctx.app).get(r.body.fotos[2])).status, 404, 'el archivo se borró del almacén');
});

test('K2 página: admin ve fotos y 3 sucursales; encargado solo la suya marcada sin fotos; ?nuevo=1&suc abre el alta', async (t) => {
  const ctx = await crearAppDePrueba();
  t.after(ctx.limpiar);
  const admin = await entrar(ctx.app, 'admin');
  const p = await admin.get('/panel/inventario?nuevo=1&suc=her-vaz');
  assert.equal(p.status, 200);
  assert.match(p.text, /Productos en inventario/);
  assert.match(p.text, /data-dd-bloque-fotos/);
  assert.match(p.text, /Agregar nuevo producto/);
  assert.match(p.text, /Deja en blanco \(o en 0\) las sucursales que no tengan esa talla\./);
  const d = datosDe(p.text, 'dd-datos-inventario');
  assert.deepEqual(d.alta, { abrir: true, sucursalId: 3 });
  assert.deepEqual(d.sucursales.map((s) => s.nombre), ['Don David', 'El Inge', 'Her-Vaz']);
  assert.ok(d.productos.length > 0 && d.indicadores.pares > 0);
  assert.equal(d.puedeFotos, true);

  const enc = await entrar(ctx.app, 'encargado');
  const pe = await enc.get('/panel/inventario?nuevo=1&suc=Her-Vaz');
  assert.equal(pe.status, 200);
  assert.doesNotMatch(pe.text, /data-dd-bloque-fotos/);
  const de = datosDe(pe.text, 'dd-datos-inventario');
  assert.deepEqual(de.alta, { abrir: true, sucursalId: null }, 'no maneja Her-Vaz: abre sin marcarla');
  assert.deepEqual(de.sucursales.map((s) => s.nombre), ['Don David']);
  assert.match(pe.text, /checked[^>]*disabled|disabled[^>]*checked/);
  assert.equal((await request(ctx.app).get('/panel/inventario')).status, 401);
});
