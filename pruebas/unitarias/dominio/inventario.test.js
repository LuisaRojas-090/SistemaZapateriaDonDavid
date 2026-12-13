import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as I from '../../../src/dominio/reglas-negocio/inventario.js';
import { ErrorConflicto } from '../../../src/dominio/errores.js';

const sucursales = [
  { id: 1, nombre: 'Don David', principal: true, activa: true },
  { id: 2, nombre: 'El Inge', principal: false, activa: true },
  { id: 3, nombre: 'Her-Vaz', principal: false, activa: false },
];
// DD-1110 de la semilla
const existencias = [
  { sku: 'DD-1110', sucursalId: 1, talla: 27, pares: 5 },
  { sku: 'DD-1110', sucursalId: 1, talla: 28, pares: 6 },
  { sku: 'DD-1110', sucursalId: 2, talla: 26, pares: 5 },
  { sku: 'DD-1110', sucursalId: 3, talla: 30, pares: 3 },
  { sku: 'DD-1110', sucursalId: 2, talla: 29, pares: 0 },
];

test('pares por sucursal, tallas del modelo y tallas disponibles', () => {
  assert.deepEqual(I.paresPorSucursal(existencias), { 1: 11, 2: 5, 3: 3 });
  assert.equal(I.totalPares(existencias), 19);
  assert.deepEqual(I.tallasDelModelo({ tallas: [25, 26] }, existencias), [25, 26, 27, 28, 29, 30]);
  assert.deepEqual(I.tallasDisponibles(existencias, 2), [26]);
  assert.equal(I.existenciaDe(existencias, 1, 28), 6);
  assert.equal(I.existenciaDe(existencias, 1, 30), 0);
});

test('6.9 / 6.16 disponibilidad pública solo en sucursales activas', () => {
  assert.deepEqual(I.sucursalesConExistencia(existencias, sucursales).map((s) => s.nombre), ['Don David', 'El Inge']);
  assert.ok(I.disponibleEnSucursalesActivas(existencias, sucursales));
  const soloEnInactiva = [{ sku: 'X', sucursalId: 3, talla: 25, pares: 4 }];
  assert.ok(!I.disponibleEnSucursalesActivas(soloEnInactiva, sucursales), 'Her-Vaz inactiva no cuenta');
  assert.ok(!I.disponibleEnSucursalesActivas([{ sku: 'X', sucursalId: 1, talla: 25, pares: 0 }], sucursales));
});

test('6.12 stock crítico: de 1 a 3 pares por modelo y sucursal (0 es agotado)', () => {
  const filas = [
    { sku: 'A', sucursalId: 1, talla: 25, pares: 2 },
    { sku: 'A', sucursalId: 1, talla: 26, pares: 1 },
    { sku: 'A', sucursalId: 2, talla: 25, pares: 4 },
    { sku: 'B', sucursalId: 1, talla: 25, pares: 0 },
    { sku: 'C', sucursalId: 2, talla: 25, pares: 1 },
  ];
  assert.deepEqual(I.stockCritico(filas), [
    { sku: 'A', sucursalId: 1, pares: 3 },
    { sku: 'C', sucursalId: 2, pares: 1 },
  ]);
});

test('6.14 diferencias de existencias generan Entrada/Salida', () => {
  const antes = [{ sucursalId: 1, talla: 25, pares: 3 }, { sucursalId: 1, talla: 26, pares: 2 }];
  const despues = [{ sucursalId: 1, talla: 25, pares: 5 }, { sucursalId: 2, talla: 27, pares: 1 }];
  assert.deepEqual(I.diferenciasDeExistencias(antes, despues), [
    { sucursalId: 1, talla: 25, antes: 3, despues: 5, diferencia: 2, tipo: 'Entrada' },
    { sucursalId: 1, talla: 26, antes: 2, despues: 0, diferencia: -2, tipo: 'Salida' },
    { sucursalId: 2, talla: 27, antes: 0, despues: 1, diferencia: 1, tipo: 'Entrada' },
  ]);
});

test('F5 matriz de tallas y sucursales: M-PR-01 a M-PR-08', () => {
  const dd = { id: 1, nombre: 'Don David' };
  const hv = { id: 3, nombre: 'Her-Vaz' };
  let r = I.validarMatrizExistencias([], []);
  assert.deepEqual(r.errores, ['Marca al menos una sucursal donde existe el producto.', 'Agrega al menos una talla con existencia.']);
  r = I.validarMatrizExistencias([{ talla: '17', pares: { 1: 2 } }], [dd]);
  assert.deepEqual(r.errores, ['Cada talla debe ser un número entre 18 y 35.']);
  r = I.validarMatrizExistencias([{ talla: 25, pares: { 1: 2 } }, { talla: '25', pares: { 1: 1 } }], [dd]);
  assert.deepEqual(r.errores, ['La talla 25 está repetida.']);
  r = I.validarMatrizExistencias([{ talla: 25, pares: { 1: '' } }], [dd]);
  assert.deepEqual(r.errores, ['La talla 25 no tiene pares en ninguna sucursal. Escribe la cantidad o quita la fila.']);
  r = I.validarMatrizExistencias([{ talla: 25, pares: { 1: '2.5' } }], [dd]);
  assert.deepEqual(r.errores, ['La cantidad de la talla 25 en Don David no es válida.']);
  r = I.validarMatrizExistencias([{ talla: 25, pares: { 1: 2, 3: 0 } }], [dd, hv]);
  assert.deepEqual(r.errores, ['Her-Vaz está marcada pero no tiene pares. Escribe cantidades o desmárcala.']);
  r = I.validarMatrizExistencias([{ talla: 25, pares: { 1: 2 } }, { talla: 26, pares: { 1: '', 3: '4' } }], [dd, hv]);
  assert.ok(r.valido);
  assert.deepEqual(r.existencias, [{ sucursalId: 1, talla: 25, pares: 2 }, { sucursalId: 3, talla: 26, pares: 4 }]);
});

test('6.14 alta: los pares se SUMAN a los existentes', () => {
  const r = I.existenciasResultantes({
    actuales: [{ sku: 'X', sucursalId: 1, talla: 25, pares: 3 }],
    capturadas: [{ sucursalId: 1, talla: 25, pares: 2 }, { sucursalId: 1, talla: 26, pares: 1 }],
    sucursalesMarcadas: [1],
    sucursalesManejables: [1, 2, 3],
    modo: 'alta',
  });
  assert.deepEqual(r.existencias, [{ sucursalId: 1, talla: 25, pares: 5 }, { sucursalId: 1, talla: 26, pares: 1 }]);
  assert.deepEqual(r.movimientos.map((m) => [m.talla, m.diferencia, m.tipo, m.motivo]), [
    [25, 2, 'Entrada', 'Alta / entrada de mercancía'],
    [26, 1, 'Entrada', 'Alta / entrada de mercancía'],
  ]);
});

test('6.14 edición: reemplaza; la sucursal desmarcada pierde sus pares con movimiento', () => {
  const r = I.existenciasResultantes({
    actuales: [
      { sku: 'X', sucursalId: 1, talla: 25, pares: 3 },
      { sku: 'X', sucursalId: 3, talla: 26, pares: 4 },
      { sku: 'X', sucursalId: 2, talla: 27, pares: 9 },
    ],
    capturadas: [{ sucursalId: 1, talla: 25, pares: 1 }],
    sucursalesMarcadas: [1],
    sucursalesManejables: [1, 3],
    modo: 'edicion',
  });
  assert.deepEqual(r.existencias, [{ sucursalId: 1, talla: 25, pares: 1 }, { sucursalId: 3, talla: 26, pares: 0 }], 'El Inge (no manejable) no se toca');
  assert.deepEqual(r.movimientos.map((m) => [m.sucursalId, m.diferencia, m.tipo, m.motivo]), [
    [1, -2, 'Salida', 'Ajuste desde edición'],
    [3, -4, 'Salida', 'Baja en sucursal (desde edición)'],
  ]);
});

test('6.15 baja de producto: 0 en las sucursales manejables, con motivo', () => {
  const r = I.bajaDeProducto([{ sku: 'X', sucursalId: 1, talla: 25, pares: 3 }, { sucursalId: 2, talla: 25, pares: 2 }], [1]);
  assert.deepEqual(r.existencias, [{ sucursalId: 1, talla: 25, pares: 0 }]);
  assert.equal(r.movimientos[0].motivo, 'Baja de producto');
  assert.equal(r.movimientos[0].tipo, 'Salida');
});

test('6.16 la sucursal principal no se puede desactivar', () => {
  assert.throws(() => I.validarCambioActiva(sucursales[0], false), (e) => e instanceof ErrorConflicto && e.codigo === 'M-SU-03');
  assert.doesNotThrow(() => I.validarCambioActiva(sucursales[1], false));
  assert.doesNotThrow(() => I.validarCambioActiva(sucursales[0], true));
});

test('6.17 fotos: JPEG/PNG/WebP de hasta 2 MB, 4 ranuras, 800 px', () => {
  assert.equal(I.validarFoto({ tipoMime: 'image/jpeg', tamano: 500_000 }), null);
  assert.equal(I.validarFoto({ tipoMime: 'image/webp', tamano: 2 * 1024 * 1024 }), null);
  assert.equal(I.validarFoto({ tipoMime: 'image/gif', tamano: 1000 }), 'M-PR-09');
  assert.equal(I.validarFoto({ tipoMime: 'image/png', tamano: 2 * 1024 * 1024 + 1 }), 'M-PR-09');
  assert.equal(I.FOTOS.maximo, 4);
  assert.equal(I.FOTOS.ladoMaximo, 800);
});
