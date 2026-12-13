// API /api/v1/catalogo/* y páginas P1–P3 (agente 06). Escenarios 4, 5 y 16 (parte de catálogo).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { contar, crearAppDePrueba, tarjetaDe } from './_app.js';

let ctx;
before(async () => {
  ctx = await crearAppDePrueba();
});
after(() => ctx.limpiar());

test('API: GET /catalogo/productos con filtros, Cache-Control público y forma del contrato', async () => {
  const r = await request(ctx.app).get('/api/v1/catalogo/productos?suc=3&tal=30');
  assert.equal(r.status, 200);
  assert.equal(r.headers['cache-control'], 'public, max-age=60');
  assert.deepEqual(Object.keys(r.body).sort(), ['masVendidos', 'pagina', 'paginas', 'porPagina', 'productos', 'total', 'totalModelos']);
  assert.deepEqual(r.body.productos.map((p) => p.sku), ['DD-1110']);
  assert.equal(r.body.totalModelos, 9);
});

test('API: detalle y 404 "Modelo no encontrado." en JSON', async () => {
  const r = await request(ctx.app).get('/api/v1/catalogo/productos/DD-1110');
  assert.equal(r.status, 200);
  assert.equal(r.headers['cache-control'], 'public, max-age=60');
  assert.deepEqual(r.body.producto.todasLasTallas, [25, 26, 27, 28, 29, 30]);
  assert.equal(r.body.anticipoSugerido, 195);
  const n = await request(ctx.app).get('/api/v1/catalogo/productos/NO-EXISTE');
  assert.equal(n.status, 404);
  assert.deepEqual(n.body.error.tipo, 'no_encontrado');
  assert.equal(n.body.error.mensaje, 'Modelo no encontrado.');
});

test('API: filtros con conteos, tallas 22–30 y solo sucursales activas', async () => {
  const r = await request(ctx.app).get('/api/v1/catalogo/filtros');
  assert.equal(r.status, 200);
  assert.equal(r.headers['cache-control'], 'public, max-age=60');
  assert.deepEqual(r.body.tallas, [22, 23, 24, 25, 26, 27, 28, 29, 30]);
  assert.deepEqual(r.body.sucursales.map((s) => s.nombre), ['Don David', 'El Inge', 'Her-Vaz']); // "Cerrada" (inactiva) no
  assert.deepEqual(r.body.marcas.find((m) => m.valor === 'Yukon'), { valor: 'Yukon', conteo: 3 });
  assert.equal(r.body.precioMin, 650);
  assert.equal(r.body.precioMax, 1450);
});

test('P1 portada: franja, buscador a /catalogo, chips de categoría, más vendidos y 4 sugerencias', async () => {
  const r = await request(ctx.app).get('/');
  assert.equal(r.status, 200);
  assert.match(r.text, /<title>Inicio · Zapatería Don David<\/title>/);
  assert.match(r.text, /<meta name="description"/);
  assert.match(r.text, /Botas, guaraches y calzado de trabajo/);
  assert.match(r.text, /<form action="\/catalogo" method="get"/);
  assert.match(r.text, /href="\/catalogo\?cat=Vaquera"/);
  assert.match(r.text, />Ver todo</);
  assert.equal(contar(r.text, 'data-dd-tarjeta-producto'), 7);
  assert.equal(contar(r.text, '<h1'), 1);
});

test('P2 escenario 4: filtrado por Her-Vaz resalta Her-Vaz en todas las tarjetas visibles y lo lleva en el enlace', async () => {
  const r = await request(ctx.app).get('/catalogo?suc=Her-Vaz');
  assert.equal(r.status, 200);
  assert.match(r.text, /6 de 9 modelos/);
  assert.match(r.text, /Filtros \(<span data-dd-filtros-activos>1<\/span>\)/);
  assert.match(r.text, /aria-label="Quitar filtro Her-Vaz"/);
  assert.match(r.text, /type="checkbox" id="[^"]+" name="suc" value="Her-Vaz" checked/);
  for (const sku of ['DD-1045', 'DD-1110', 'DD-1120', 'DD-1201', 'DD-1202', 'DD-1301']) {
    const t = tarjetaDe(r.text, sku);
    assert.match(t, /class="dd-chip dd-chip--resaltado" aria-current="true"[^>]*>(<[^>]+>)*<span>Her-Vaz/, sku);
    assert.match(t, new RegExp(`href="/producto/${sku}\\?suc=Her-Vaz" data-dd-enlace-detalle`), sku);
  }
  // los que no cumplen quedan ocultos (la página funciona sin JS)
  assert.match(r.text, /<li class="col" data-sku="DD-1067" hidden>/);
});

test('P2: sin resultados muestra el estado vacío con "Limpiar filtros"; valores inválidos se ignoran', async () => {
  const r = await request(ctx.app).get('/catalogo?buscar=zzzz');
  assert.match(r.text, /0 de 9 modelos/);
  assert.match(r.text, /<div data-dd-vacio>/);
  assert.match(r.text, /Ningún modelo cumple todos los filtros/);
  assert.match(r.text, /Quita alguno de los filtros activos o límpialos todos\./);
  assert.match(r.text, /Limpiar filtros/);
  const raro = await request(ctx.app).get('/catalogo?tal=99&ord=x&suc=Cerrada');
  assert.equal(raro.status, 200);
  assert.match(raro.text, /9 de 9 modelos/);
});

test('P2: tarjeta de producto accesible y sin enlaces anidados', async () => {
  const r = await request(ctx.app).get('/catalogo');
  const t = tarjetaDe(r.text, 'DD-1130');
  assert.match(t, /aria-label="Más información"/);
  assert.match(t, /aria-expanded="false"/);
  assert.match(t, /Sin imagen/);
  assert.match(t, /Agotado<\/span>/);
  assert.match(t, /Sin existencia en sucursales/);
  assert.match(t, /Material: Piel labrada/);
  assert.match(tarjetaDe(r.text, 'DD-1110'), /Más vendido/);
  assert.match(tarjetaDe(r.text, 'DD-1110'), /Tallas: 26 · 27 · 28 · 29 · 30/);
  // ningún <a> dentro de otro <a>
  for (const trozo of r.text.split('<a ').slice(1)) assert.ok(trozo.indexOf('</a>') < (trozo.indexOf('<a ') === -1 ? Infinity : trozo.indexOf('<a ')));
  assert.doesNotMatch(r.text, /<script>|<script(?![^>]*\bsrc=)[^>]*>/);
  assert.doesNotMatch(r.text, /\sonclick=|\sstyle="/);
});

test('P3 escenario 5: DD-1110 en El Inge con talla 30 muestra la sugerencia Her-Vaz y no ofrece apartar', async () => {
  const r = await request(ctx.app).get('/producto/DD-1110?suc=El%20Inge&talla=30');
  assert.equal(r.status, 200);
  assert.match(r.text, /<title>Bota Roper Piel Miel · Zapatería Don David<\/title>/);
  assert.match(r.text, /La talla 30 sí está en otra sucursal:/);
  assert.match(r.text, /href="\/producto\/DD-1110\?suc=Her-Vaz&amp;talla=30" data-dd-cambiar-sucursal="3"/);
  assert.match(r.text, /Talla 30 agotada en El Inge/);
  assert.match(r.text, /aria-disabled="true"/);
  assert.match(r.text, /Talla \(MX\) en El Inge/);
  assert.match(r.text, /Anticipo 15%: \$195/);
  const h = await request(ctx.app).get('/producto/DD-1110?suc=Her-Vaz&talla=30');
  assert.match(h.text, /href="\/apartar\/DD-1110\?talla=30&amp;suc=Her-Vaz"/);
  assert.match(h.text, /Apartar talla 30 en Her-Vaz/);
});

test('P3: SKU inexistente → 404 con "Modelo no encontrado." y enlace al catálogo', async () => {
  const r = await request(ctx.app).get('/producto/NO-EXISTE');
  assert.equal(r.status, 404);
  assert.match(r.text, /Modelo no encontrado\./);
  assert.match(r.text, /href="\/catalogo"/);
});

test('escenario 16 (catálogo): al desactivar El Inge desaparece de las tarjetas, de los filtros y del detalle', async () => {
  const otro = await crearAppDePrueba();
  try {
    await otro.contenedor.repos.sucursales.actualizar(2, { activa: false });
    const c = await request(otro.app).get('/catalogo');
    assert.doesNotMatch(c.text, /El Inge/);
    const d = await request(otro.app).get('/producto/DD-1045?suc=El%20Inge');
    assert.doesNotMatch(d.text, /El Inge/);
    assert.match(d.text, /Apartar talla 25 en Don David/);
  } finally {
    otro.limpiar();
  }
});
