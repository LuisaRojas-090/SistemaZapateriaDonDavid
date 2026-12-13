// Casos de uso del catálogo público (agente 06): filtros combinados, sucursal + talla, sucursal inactiva oculta,
// más vendidos con y sin ventas, portada y detalle.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { consultarCatalogo, consultarDetalle, consultarFiltros, consultarPortada } from '../../../src/aplicacion/casos-uso/catalogo/index.js';
import { crearContenedorDePrueba } from '../autenticacion/_infra.js';

const ctx = {};
const skus = (r) => r.productos.map((p) => p.sku);

async function venta(contenedor, folio, sku, pares, fecha) {
  await contenedor.repos.ventas.crear({
    folio, sucursalId: 1, usuarioId: 1, fecha,
    partidas: [{ sku, nombre: sku, talla: 26, pares, precioUnitario: 100, subtotal: 100 * pares }],
  });
}

test('sin filtros: los 9 modelos, ordenados por más vendidos y con la forma ProductoCatalogo', async () => {
  const { contenedor } = await crearContenedorDePrueba();
  const r = await consultarCatalogo(contenedor, ctx, {});
  assert.equal(r.total, 9);
  assert.equal(r.totalModelos, 9);
  assert.equal(r.porPagina, 24);
  assert.equal(r.pagina, 1);
  assert.equal(r.paginas, 1);
  assert.deepEqual(r.masVendidos, ['DD-1045', 'DD-1067', 'DD-1110']);
  assert.deepEqual(skus(r).slice(0, 3), ['DD-1045', 'DD-1067', 'DD-1110']);
  const p = r.productos.find((x) => x.sku === 'DD-1110');
  assert.equal(p.masVendido, true);
  assert.equal(p.disponible, true);
  assert.deepEqual(p.sucursales.map((s) => s.nombre), ['Don David', 'El Inge', 'Her-Vaz']);
  assert.deepEqual(p.sucursales[2], { sucursalId: 3, nombre: 'Her-Vaz', activa: true, pares: 11, tallas: [{ talla: 28, pares: 8 }, { talla: 30, pares: 3 }] });
  assert.equal(r.productos.find((x) => x.sku === 'DD-1130').disponible, false); // 6.9: sin pares → Agotado
  assert.ok(!JSON.stringify(r).includes('hashContrasena'));
});

test('filtros combinados: categoría + género + precio (min > max se intercambian) + orden', async () => {
  const { contenedor } = await crearContenedorDePrueba();
  const r = await consultarCatalogo(contenedor, ctx, { cat: 'Vaquera', gen: 'Dama', min: '1400', max: '1300', ord: 'precio-desc' });
  assert.deepEqual(skus(r), ['DD-1130']); // 1300–1400 (intercambiados): solo DD-1130 ($1,399)
  const r2 = await consultarCatalogo(contenedor, ctx, { cat: 'Vaquera', gen: 'Dama', min: '1450', max: '1250', ord: 'precio-desc' });
  assert.deepEqual(skus(r2), ['DD-1120', 'DD-1130', 'DD-1140']);
  const r3 = await consultarCatalogo(contenedor, ctx, { cat: 'Vaquera', gen: 'Dama', solo: '1', ord: 'precio-asc' });
  assert.deepEqual(skus(r3), ['DD-1140', 'DD-1120']); // DD-1130 agotado
  const r4 = await consultarCatalogo(contenedor, ctx, { buscar: 'nubuck' });
  assert.deepEqual(skus(r4), ['DD-1067']);
  const r5 = await consultarCatalogo(contenedor, ctx, { marca: 'yukon,Cheyenne', ord: 'nombre' });
  assert.equal(r5.total, 5);
});

test('sucursal + talla: el modelo debe tener esa talla en alguna de las sucursales elegidas (ids o nombres)', async () => {
  const { contenedor } = await crearContenedorDePrueba();
  const porNombre = await consultarCatalogo(contenedor, ctx, { suc: 'Her-Vaz', tal: '30' });
  assert.deepEqual(skus(porNombre), ['DD-1110']);
  const porId = await consultarCatalogo(contenedor, ctx, { suc: '3', tal: ['30'] });
  assert.deepEqual(skus(porId), ['DD-1110']);
  const elInge = await consultarCatalogo(contenedor, ctx, { suc: 'el inge', tal: '30' });
  assert.deepEqual(skus(elInge), []);
  const soloSucursal = await consultarCatalogo(contenedor, ctx, { suc: 'Her-Vaz' });
  assert.equal(soloSucursal.total, 6);
  assert.ok(soloSucursal.productos.every((p) => p.sucursales.some((s) => s.nombre === 'Her-Vaz')));
});

test('6.16: una sucursal inactiva no aparece en el catálogo, ni en los filtros, ni en el detalle; ?suc inactiva se ignora', async () => {
  const { contenedor } = await crearContenedorDePrueba(); // sucursal 4 "Cerrada" inactiva
  await contenedor.repos.existencias.fijar('DD-1130', 4, 24, 5); // el único par del modelo está en la inactiva
  await contenedor.repos.sucursales.actualizar(2, { activa: false }); // escenario 16: se desactiva El Inge
  const r = await consultarCatalogo(contenedor, ctx, {});
  const nombres = new Set(r.productos.flatMap((p) => p.sucursales.map((s) => s.nombre)));
  assert.deepEqual([...nombres].sort(), ['Don David', 'Her-Vaz']);
  assert.equal(r.productos.find((p) => p.sku === 'DD-1130').disponible, false);
  const ignorada = await consultarCatalogo(contenedor, ctx, { suc: 'El Inge' });
  assert.equal(ignorada.total, 9);
  const f = await consultarFiltros(contenedor, ctx);
  assert.deepEqual(f.sucursales, [{ id: 1, nombre: 'Don David' }, { id: 3, nombre: 'Her-Vaz' }]);
  const d = await consultarDetalle(contenedor, ctx, { sku: 'DD-1110' });
  assert.deepEqual(d.producto.sucursales.map((s) => s.nombre), ['Don David', 'Her-Vaz']);
});

test('6.13 más vendidos: sin ventas se usan los de la semilla; con ventas de 30 días manda el ranking', async () => {
  const { contenedor } = await crearContenedorDePrueba();
  const ahora = contenedor.reloj.ahora().getTime();
  const sin = await consultarPortada(contenedor, ctx);
  assert.deepEqual(sin.masVendidos.map((p) => p.sku), ['DD-1045', 'DD-1067', 'DD-1110']);

  await venta(contenedor, 'V-000001', 'DD-1301', 5, new Date(ahora - 2 * 86400000).toISOString());
  await venta(contenedor, 'V-000002', 'DD-1202', 2, new Date(ahora - 1 * 86400000).toISOString());
  await venta(contenedor, 'V-000003', 'DD-1201', 9, new Date(ahora - 40 * 86400000).toISOString()); // fuera de los 30 días
  const con = await consultarPortada(contenedor, ctx);
  assert.deepEqual(con.masVendidos.map((p) => p.sku), ['DD-1301', 'DD-1202', 'DD-1045']); // se completa con la semilla
  assert.ok(con.masVendidos.every((p) => p.masVendido));
  const catalogo = await consultarCatalogo(contenedor, ctx, { top: '1' });
  assert.deepEqual(skus(catalogo), ['DD-1301', 'DD-1202', 'DD-1045']);
});

test('portada: 4 sugerencias disponibles que no son más vendidos y categorías con productos', async () => {
  const { contenedor } = await crearContenedorDePrueba();
  const r = await consultarPortada(contenedor, ctx);
  assert.equal(r.sugerencias.length, 4);
  assert.ok(r.sugerencias.every((p) => p.disponible && !p.masVendido));
  assert.ok(!r.sugerencias.some((p) => p.sku === 'DD-1130'));
  assert.deepEqual(r.categorias.map((c) => c.valor), ['Casual', 'Fútbol', 'Guarache', 'Trabajo', 'Vaquera']);
  assert.equal(r.categorias.find((c) => c.valor === 'Vaquera').conteo, 4);
});

test('detalle: todasLasTallas, anticipo sugerido de 1 par y 404 "Modelo no encontrado."', async () => {
  const { contenedor } = await crearContenedorDePrueba();
  const d = await consultarDetalle(contenedor, ctx, { sku: 'dd-1110' });
  assert.equal(d.producto.sku, 'DD-1110');
  assert.deepEqual(d.producto.todasLasTallas, [25, 26, 27, 28, 29, 30]);
  assert.equal(d.anticipoSugerido, 195); // 15 % de 1299 redondeado
  await assert.rejects(consultarDetalle(contenedor, ctx, { sku: 'NO-EXISTE' }), (e) => e.tipo === 'no_encontrado' && e.mensaje === 'Modelo no encontrado.');
});

test('paginación de la API: 24 por página; página fuera de rango → la última', async () => {
  const { contenedor } = await crearContenedorDePrueba();
  const r = await consultarCatalogo(contenedor, ctx, { pagina: '7' });
  assert.equal(r.pagina, 1);
  assert.equal(r.paginas, 1);
  const chica = await consultarCatalogo(contenedor, ctx, { pagina: '2' }, { porPagina: 4 });
  assert.equal(chica.productos.length, 4);
  assert.equal(chica.paginas, 3);
  const invalida = await consultarCatalogo(contenedor, ctx, { pagina: 'x', ord: 'raro', tal: '99' });
  assert.equal(invalida.pagina, 1);
  assert.equal(invalida.total, 9); // valores inválidos se ignoran
});
