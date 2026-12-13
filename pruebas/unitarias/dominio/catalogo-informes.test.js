import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../../../src/dominio/reglas-negocio/catalogo.js';
import * as R from '../../../src/dominio/reglas-negocio/informes.js';

const ahora = '2026-12-13T18:00:00.000Z';
const productos = [
  { sku: 'DD-1045', nombre: 'Mocasín Piel Clásico', marca: 'Duran', categoria: 'Casual', genero: 'Caballero', material: 'Piel vacuno', precio: 899, tallas: [25, 26], masVendidoSemilla: true },
  { sku: 'DD-1067', nombre: 'Bota Industrial Piel Nubuck', marca: 'Duran', categoria: 'Trabajo', genero: 'Caballero', material: 'Piel nubuck', precio: 1199, tallas: [27], masVendidoSemilla: true },
  { sku: 'DD-1110', nombre: 'Bota Roper Piel Miel', marca: 'Yukon', categoria: 'Vaquera', genero: 'Caballero', material: 'Piel vacuno', precio: 1299, tallas: [28, 30], masVendidoSemilla: true },
  { sku: 'DD-1301', nombre: 'Tenis de Fútbol Rápido', marca: 'El Cubilete', categoria: 'Fútbol', genero: 'Unisex', material: 'Sintético', precio: 749, tallas: [24], masVendidoSemilla: false },
  { sku: 'DD-1130', nombre: 'Bota Vaquera Grabado Avestruz', marca: 'Yukon', categoria: 'Vaquera', genero: 'Dama', material: 'Piel labrada', precio: 1399, tallas: [22], masVendidoSemilla: false },
];
const venta = (folio, fecha, partidas, extra = {}) => ({ folio, fecha, sucursalId: 1, formaPago: 'Efectivo', total: partidas.reduce((s, p) => s + p.subtotal, 0), partidas, ...extra });

test('6.13 más vendidos: top 3 de 30 días, completado con la semilla', () => {
  const ventas = [
    venta('V-1', '2026-12-10T10:00:00Z', [{ sku: 'DD-1301', pares: 3, subtotal: 2247 }]),
    venta('V-2', '2026-12-01T10:00:00Z', [{ sku: 'DD-1130', pares: 1, subtotal: 1399 }]),
    venta('V-3', '2026-10-01T10:00:00Z', [{ sku: 'DD-1067', pares: 9, subtotal: 1 }]), // fuera de 30 días
  ];
  assert.deepEqual(C.masVendidos(ventas, productos, ahora).map((p) => p.sku), ['DD-1301', 'DD-1130', 'DD-1045']);
  assert.deepEqual(C.masVendidos([], productos, ahora).map((p) => p.sku), ['DD-1045', 'DD-1067', 'DD-1110']);
});

test('P2 filtros del catálogo: texto, casillas, precio, talla + sucursal y orden', () => {
  const sucursales = [{ id: 1, activa: true }, { id: 2, activa: true }, { id: 3, activa: false }];
  const conEx = productos.map((p) => ({ ...p, existencias: [] }));
  conEx[2].existencias = [{ sucursalId: 2, talla: 30, pares: 3 }, { sucursalId: 1, talla: 28, pares: 1 }];
  conEx[0].existencias = [{ sucursalId: 3, talla: 25, pares: 5 }];
  const ctx = { sucursales, masVendidos: ['DD-1110'] };
  const skus = (f) => C.filtrarCatalogo(conEx, f, ctx).map((p) => p.sku);
  assert.deepEqual(skus({ buscar: 'futbol' }), ['DD-1301']);
  assert.deepEqual(skus({ buscar: 'dd-1110' }), ['DD-1110']);
  assert.deepEqual(skus({ marca: ['yukon'], gen: ['Dama'] }), ['DD-1130']);
  assert.deepEqual(skus({ min: 1300, max: 900 }), ['DD-1067', 'DD-1110'], 'mínimo > máximo se intercambian');
  assert.deepEqual(skus({ solo: true }), ['DD-1110'], 'Her-Vaz inactiva no cuenta para "solo con existencia"');
  assert.deepEqual(skus({ suc: ['2'], tal: [30] }), ['DD-1110']);
  assert.deepEqual(skus({ suc: ['1'], tal: [30] }), [], 'la talla debe estar en la sucursal elegida');
  assert.equal(skus({ suc: ['3'] }).length, 5, 'una sucursal inactiva en la URL se ignora');
  assert.deepEqual(skus({ top: true }), ['DD-1110']);
  assert.deepEqual(C.ordenarCatalogo(conEx, 'precio-asc').map((p) => p.precio), [749, 899, 1199, 1299, 1399]);
  assert.deepEqual(C.ordenarCatalogo(conEx, 'precio-desc').map((p) => p.precio)[0], 1399);
  assert.equal(C.ordenarCatalogo(conEx, 'nombre')[0].sku, 'DD-1067');
  assert.equal(C.ordenarCatalogo(conEx, 'vendidos', ['DD-1301'])[0].sku, 'DD-1301');
  assert.deepEqual(C.sugerencias(conEx, ['DD-1301'], sucursales).map((p) => p.sku), ['DD-1110']);
  const op = C.opcionesDeFiltro(productos);
  assert.deepEqual(op.marcas.find((m) => m.valor === 'Yukon'), { valor: 'Yukon', conteo: 2 });
  assert.equal(op.precioMin, 749);
  assert.equal(op.precioMax, 1399);
});

test('K1 informes: totales, ranking, corte de caja con anticipos, apartados y stock crítico', () => {
  const ventas = [
    venta('V-000001', '2026-12-13T15:00:00Z', [{ sku: 'DD-1110', pares: 1, subtotal: 1299 }], { formaPago: 'Efectivo' }),
    venta('V-000002', '2026-12-13T16:00:00Z', [{ sku: 'DD-1045', pares: 2, subtotal: 1798 }, { sku: 'DD-1110', pares: 1, subtotal: 1299 }], { formaPago: 'Tarjeta de débito', sucursalId: 2 }),
  ];
  assert.deepEqual(R.totalesVentas(ventas), { vendido: 4396, tickets: 2, pares: 4 });
  const ranking = R.rankingProductos(ventas, productos, 10);
  assert.deepEqual(ranking.map((r) => [r.posicion, r.sku, r.pares, r.importe]), [[1, 'DD-1110', 2, 2598], [2, 'DD-1045', 2, 1798]]);
  const corte = R.corteDeCaja(ventas, [{ sucursalId: 1, formaPago: 'Efectivo', monto: 195, fecha: '2026-12-13T15:30:00Z' }]);
  assert.deepEqual(corte.filas.map((f) => [f.sucursalId, f.concepto, f.formaPago, f.tickets, f.total]), [
    [1, 'Anticipo', 'Efectivo', 1, 195],
    [1, 'Venta', 'Efectivo', 1, 1299],
    [2, 'Venta', 'Tarjeta de débito', 1, 3097],
  ]);
  assert.equal(corte.totalGeneral, 4591);
  assert.equal(R.filtrarPorPeriodo(ventas, { sucursalIds: [2] }).length, 1);
  const apartados = [
    { estado: 'Confirmada', pares: 1, sucursalId: 1, fechaLimite: '2027-01-01T00:00:00Z' },
    { estado: 'Apartado', pares: 2, sucursalId: 2, fechaLimite: '2027-01-01T00:00:00Z' },
    { estado: 'Apartado', pares: 5, sucursalId: 1, fechaLimite: '2026-01-01T00:00:00Z' },
    { estado: 'Registrada', pares: 3, sucursalId: 1, fechaLimite: '2027-01-01T00:00:00Z' },
  ];
  assert.equal(R.paresEnApartado(apartados, ahora), 3);
  assert.equal(R.paresEnApartado(apartados, ahora, [1]), 1);
  const critico = R.stockCriticoDetallado([{ sku: 'DD-1110', sucursalId: 3, talla: 30, pares: 3 }, { sku: 'DD-1110', sucursalId: 1, talla: 27, pares: 5 }], productos);
  assert.deepEqual(critico, [{ sku: 'DD-1110', sucursalId: 3, pares: 3, nombre: 'Bota Roper Piel Miel', marca: 'Yukon' }]);
});
