// API /api/v1/informes/* y página K1 (agente 12). Escenario 8 (corte de caja con anticipo y saldo), escenario 12
// (venta de 2 modelos aparece en informes), escenario 18 (CSV con acentos), permisos por rol y alcance del encargado.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { crearAppDePrueba, datosDe, entrar } from './_app.js';

const DON_DAVID = 1;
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

const leerCsv = (res, cb) => {
  const trozos = [];
  res.on('data', (c) => trozos.push(c));
  res.on('end', () => cb(null, Buffer.concat(trozos)));
};

test('escenario 8: la entrega cobra solo el saldo y el corte de caja muestra anticipo + saldo y cuadra', async (t) => {
  const ctx = await crearAppDePrueba();
  t.after(ctx.limpiar);
  const { app } = ctx;
  const cliente = await conSesion(app, 'cliente1');
  const ap = await cliente.post('/api/v1/apartados').send({ sku: 'DD-1110', sucursalId: HER_VAZ, talla: 30, pares: 1 });
  assert.equal(ap.status, 201);
  const folio = ap.body.apartado.folio;

  const vendedor = await conSesion(app, 'vendedor', HER_VAZ);
  assert.equal((await vendedor.post(`/api/v1/apartados/${folio}/confirmacion`).send({ idOperacion: randomUUID() })).status, 200);
  assert.equal((await vendedor.post(`/api/v1/apartados/${folio}/anticipo`).send({ monto: 195, formaPago: 'Efectivo', idOperacion: randomUUID() })).status, 200);

  const admin = await conSesion(app, 'admin');
  let r = await admin.get('/api/v1/informes/resumen');
  assert.equal(r.status, 200);
  assert.equal(r.body.indicadores.paresEnApartado, 1, 'el apartado con anticipo cuenta en "Productos en apartado"');
  assert.equal(r.body.indicadores.dineroVendidoHoy, 0, 'el anticipo no es venta');

  const entrega = await vendedor.post(`/api/v1/apartados/${folio}/entrega`).send({ formaPago: 'Tarjeta de débito', idOperacion: randomUUID() });
  assert.equal(entrega.status, 200);
  assert.equal(entrega.body.venta.total, 1299 - 195);

  r = await admin.get('/api/v1/informes/resumen');
  assert.equal(r.status, 200);
  const { corteDeCaja, indicadores } = r.body;
  assert.deepEqual(corteDeCaja.filas.map((f) => [f.sucursal, f.concepto, f.formaPago, f.tickets, f.total]), [
    ['Her-Vaz', 'Venta', 'Tarjeta de débito', 1, 1104],
    ['Her-Vaz', 'Anticipo', 'Efectivo', 1, 195],
  ]);
  assert.equal(corteDeCaja.totalGeneral, 1299, 'anticipo + saldo = total del apartado');
  assert.equal(corteDeCaja.totalGeneral, indicadores.dineroVendidoHoy + 195, 'corte = ventas del día + anticipos del día');
  assert.equal(indicadores.paresEnApartado, 0, 'recogido ya no está en apartado');
  assert.deepEqual(r.body.top3.map((p) => [p.sku, p.pares]), [['DD-1110', 1]]);
  assert.deepEqual(r.body.ventasHoy.map((v) => [v.sku, v.talla, v.pares, v.subtotal]), [['DD-1110', 30, 1, 1104]]);
});

test('escenario 12: venta de 2 modelos en mostrador aparece en indicadores, ventas del día y reporte', async (t) => {
  const ctx = await crearAppDePrueba();
  t.after(ctx.limpiar);
  const encargado = await conSesion(ctx.app, 'encargado'); // Don David
  const v = await encargado.post('/api/v1/ventas').send({
    sucursalId: DON_DAVID,
    formaPago: 'Efectivo',
    partidas: [{ sku: 'DD-1045', talla: 25, pares: 1 }, { sku: 'DD-1301', talla: 26, pares: 1 }],
    idOperacion: randomUUID(),
  });
  assert.equal(v.status, 201, JSON.stringify(v.body));
  const total = v.body.venta.total;

  const r = await encargado.get('/api/v1/informes/resumen');
  assert.equal(r.status, 200);
  assert.equal(r.body.alcance, 'Don David');
  assert.equal(r.body.indicadores.dineroVendidoHoy, total);
  assert.equal(r.body.ventasHoy.length, 2);
  assert.ok(r.body.ventasHoy.every((x) => x.folio === v.body.venta.folio));
  assert.deepEqual(r.body.accesos, { apartadosPendientes: 0, traspasosPorRecibir: 0 });

  const rep = await encargado.get('/api/v1/informes/reporte?periodo=hoy');
  assert.equal(rep.status, 200);
  assert.deepEqual(rep.body.totales, { vendido: total, tickets: 1, pares: 2 });
  assert.equal(rep.body.periodo, 'hoy');
  assert.equal(rep.body.etiqueta, 'Hoy');
  assert.equal(rep.body.alcance, 'Don David');
  assert.ok(rep.body.generado);
  assert.equal(rep.body.ranking.length, 2);
  assert.equal(rep.body.ventas[0].folio, v.body.venta.folio);
  assert.ok(!JSON.stringify(rep.body).includes('hashContrasena'));
});

test('escenario 18: CSV de 30 días en UTF-8 con BOM, acentos, encabezados y nombre del archivo', async (t) => {
  const ctx = await crearAppDePrueba();
  t.after(ctx.limpiar);
  const admin = await conSesion(ctx.app, 'admin');
  const v = await admin.post('/api/v1/ventas').send({
    sucursalId: DON_DAVID,
    formaPago: 'Efectivo',
    partidas: [{ sku: 'DD-1301', talla: 26, pares: 1 }, { sku: 'DD-1140', talla: 25, pares: 1 }],
    idOperacion: randomUUID(),
  });
  assert.equal(v.status, 201, JSON.stringify(v.body));

  const r = await admin.get('/api/v1/informes/reporte.csv?periodo=30').buffer(true).parse(leerCsv);
  assert.equal(r.status, 200);
  assert.equal(r.headers['content-type'], 'text/csv; charset=utf-8');
  assert.match(r.headers['content-disposition'], /^attachment; filename="reporte-ventas-\d{4}-\d{2}-\d{2}\.csv"$/);
  const bytes = r.body;
  assert.deepEqual([...bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf], 'BOM UTF-8');
  const texto = bytes.toString('utf8');
  assert.ok(texto.includes('"Periodo","Últimos 30 días"'));
  assert.ok(texto.includes('"Tenis de Fútbol Rápido"'));
  assert.ok(texto.includes('"Botín Rodeo Punta Cuadrada"'));
  assert.ok(texto.includes('\r\n"MÁS VENDIDOS"\r\n'));
  assert.ok(texto.includes('\r\n"VENTAS DEL PERIODO"\r\n'));
});

test('permisos: vendedor 403, cliente 403 y sin sesión 401 en la API; páginas con la guardia de K1', async (t) => {
  const ctx = await crearAppDePrueba();
  t.after(ctx.limpiar);
  const { app } = ctx;
  for (const ruta of ['/api/v1/informes/resumen', '/api/v1/informes/reporte?periodo=7', '/api/v1/informes/reporte.csv?periodo=7']) {
    assert.equal((await request(app).get(ruta)).status, 401, `${ruta} sin sesión`);
  }
  const vendedor = await conSesion(app, 'vendedor');
  const cliente = await conSesion(app, 'cliente1');
  for (const ruta of ['/api/v1/informes/resumen', '/api/v1/informes/reporte', '/api/v1/informes/reporte.csv']) {
    const rv = await vendedor.get(ruta);
    assert.equal(rv.status, 403, `${ruta} vendedor`);
    assert.equal(rv.body.error.tipo, 'sin_permiso');
    assert.equal((await cliente.get(ruta)).status, 403, `${ruta} cliente`);
  }
  const pv = await vendedor.get('/panel/informes');
  assert.equal(pv.status, 403);
  assert.match(pv.text, /Acceso denegado/);
  assert.equal((await request(app).get('/panel/informes')).status, 401);
});

test('el encargado nunca ve datos de otra sucursal (API y página)', async (t) => {
  const ctx = await crearAppDePrueba();
  t.after(ctx.limpiar);
  const { app } = ctx;
  const admin = await conSesion(app, 'admin');
  const venta = (sucursalId, sku, talla) => admin.post('/api/v1/ventas').send({ sucursalId, formaPago: 'Efectivo', partidas: [{ sku, talla, pares: 1 }], idOperacion: randomUUID() });
  assert.equal((await venta(HER_VAZ, 'DD-1301', 25)).status, 201);
  assert.equal((await venta(DON_DAVID, 'DD-1140', 25)).status, 201);

  const encargado = await conSesion(app, 'encargado');
  const r = await encargado.get('/api/v1/informes/resumen');
  assert.ok(r.body.ventasHoy.every((v) => v.sucursal === 'Don David'));
  assert.ok(r.body.corteDeCaja.filas.every((f) => f.sucursalId === DON_DAVID));
  assert.ok(r.body.top3.every((p) => p.sku === 'DD-1140'));
  const csv = (await encargado.get('/api/v1/informes/reporte.csv?periodo=todo')).text;
  assert.ok(!csv.includes('Her-Vaz') && !csv.includes('DD-1301'), 'el CSV del encargado no trae Her-Vaz');
  assert.ok(csv.includes('"Sucursal","Don David"'));
  const pagina = await encargado.get('/panel/informes');
  assert.equal(pagina.status, 200);
  // Fuera de las opciones de "Trabajando en" del layout (05), la página no menciona Her-Vaz ni su venta.
  const contenido = pagina.text.replace(/<option [^>]*>[^<]*<\/option>/g, '');
  assert.ok(!contenido.includes('Her-Vaz') && !contenido.includes('DD-1301'), 'K1 del encargado sin datos de Her-Vaz');

  // El admin ve ambas
  const ra = await admin.get('/api/v1/informes/resumen');
  assert.deepEqual(ra.body.corteDeCaja.filas.map((f) => f.sucursal), ['Don David', 'Her-Vaz']);
});

test('página K1: secciones, accesos directos, periodo en la URL, sin gráficas y estilos de impresión', async (t) => {
  const ctx = await crearAppDePrueba();
  t.after(ctx.limpiar);
  const { app } = ctx;
  const admin = await conSesion(app, 'admin');
  const vacia = await admin.get('/panel/informes');
  assert.equal(vacia.status, 200);
  assert.equal(vacia.headers['cache-control'], 'no-store');
  const html = vacia.text;
  for (const texto of [
    'Dinero vendido hoy', 'Productos en apartado', 'Alertas stock crítico', 'Top 3 más vendidos', 'Corte de caja del día',
    'Ventas realizadas hoy', 'Productos con stock crítico (≤ 3 pares)', 'Reporte de ventas y más vendidos',
    'Aún no hay ventas registradas. Se llenará al cobrar en Ventas o al recoger un apartado.', 'Sin ventas hoy.',
    'Sin alertas de stock crítico.', 'Excel (CSV)', 'picture_as_pdf', 'Zapatería Don David — Reporte de ventas',
    'Excel (CSV): se abre directamente en Excel con las ventas del periodo y el ranking. PDF: se abre el cuadro de impresión; elige “Guardar como PDF”.',
  ]) {
    assert.ok(html.includes(texto), `falta "${texto}"`);
  }
  for (const [texto, href] of [
    ['Nueva venta', '/panel/punto-de-venta'],
    ['Apartados pendientes (0)', '/panel/apartados'],
    ['Traspasos por recibir (0)', '/panel/traspasos'],
    ['Agregar producto', '/panel/inventario?nuevo=1'],
  ]) {
    assert.ok(html.includes(`href="${href}"`), `acceso ${href}`);
    assert.ok(html.includes(`<span>${texto}</span>`), `acceso ${texto}`);
  }
  assert.ok(!/<canvas|<svg[^>]*class="[^"]*grafic|chart\.js|Chart\(/i.test(html), 'sin gráficas');
  assert.ok(html.includes('<style media="print">'), 'estilos de impresión de la página');
  assert.ok(html.includes('/js/informes/informes.js'));
  assert.ok(html.includes('href="/api/v1/informes/reporte.csv?periodo=hoy"'));

  const conPeriodo = await admin.get('/panel/informes?periodo=30');
  assert.ok(conPeriodo.text.includes('href="/api/v1/informes/reporte.csv?periodo=30"'));
  assert.match(conPeriodo.text, /<option value="30" selected>Últimos 30 días<\/option>/);
  const datos = datosDe(conPeriodo.text, 'dd-datos-informes');
  assert.equal(datos.reporte.periodo, '30');
  assert.match(datos.reporte.linea, /^Últimos 30 días · Todas las sucursales · generado \d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/);
  assert.equal(datos.reporte.ventas, undefined, 'la lista de ventas no se incrusta');

  const encargado = await conSesion(app, 'encargado');
  const pe = await encargado.get('/panel/informes');
  assert.equal(pe.status, 200);
  assert.match(pe.text, /Resumen de hoy · Don David/);
});
