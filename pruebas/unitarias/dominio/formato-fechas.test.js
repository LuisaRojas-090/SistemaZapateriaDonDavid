import { test } from 'node:test';
import assert from 'node:assert/strict';
import { contieneTexto, dinero, fecha, fechaArchivo, fechaHora, normalizarBusqueda, pares, redondearDinero } from '../../../src/dominio/reglas-negocio/formato.js';
import { enRango, inicioDelDia, rangoPeriodo, sumarDias } from '../../../src/dominio/reglas-negocio/fechas.js';

test('dinero: sin decimales si son ,00 y con 2 si los hay', () => {
  assert.equal(dinero(1299), '$1,299');
  assert.equal(dinero(1299.5), '$1,299.50');
  assert.equal(dinero(0), '$0');
  assert.equal(dinero(12345.678), '$12,345.68');
  assert.equal(redondearDinero(1.005), 1.01);
});

test('fechas dd/mm/aaaa y hh:mm en la zona de la operación (es-MX)', () => {
  assert.equal(fecha('2026-12-13T18:05:00.000Z'), '13/12/2026');
  assert.equal(fechaHora('2026-12-13T18:05:00.000Z'), '13/12/2026 12:05');
  assert.equal(fecha('2026-12-14T03:00:00.000Z'), '13/12/2026'); // 21:00 del 13 en México
  assert.equal(fechaArchivo('2026-12-13T18:05:00.000Z'), '2026-12-13');
  assert.equal(fecha('no es fecha'), '');
});

test('pares y búsqueda sin acentos ni mayúsculas', () => {
  assert.equal(pares(1), '1 par');
  assert.equal(pares(3), '3 pares');
  assert.equal(normalizarBusqueda('  Fútbol '), 'futbol');
  assert.ok(contieneTexto('Tenis de Fútbol Rápido', 'futbol rap'));
  assert.ok(!contieneTexto('Bota', 'guarache'));
});

test('inicio del día y periodos de reporte en hora de México', () => {
  const ahora = '2026-12-13T18:05:00.000Z';
  assert.equal(inicioDelDia(ahora), '2026-12-13T06:00:00.000Z');
  assert.equal(rangoPeriodo('hoy', ahora).desde, '2026-12-13T06:00:00.000Z');
  assert.equal(rangoPeriodo('7', ahora).desde, '2026-12-07T06:00:00.000Z');
  assert.equal(rangoPeriodo('30', ahora).etiqueta, 'Últimos 30 días');
  assert.equal(rangoPeriodo('todo', ahora).desde, null);
  assert.equal(sumarDias('2026-01-01T00:00:00.000Z', 30), '2026-01-31T00:00:00.000Z');
  assert.ok(enRango('2026-12-13T10:00:00Z', '2026-12-13T06:00:00Z', null));
  assert.ok(!enRango('2026-12-13T05:59:59Z', '2026-12-13T06:00:00Z', null));
});
