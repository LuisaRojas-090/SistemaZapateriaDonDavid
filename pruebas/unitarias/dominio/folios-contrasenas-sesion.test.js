import { test } from 'node:test';
import assert from 'node:assert/strict';
import { esFolio, esFolioProvisional, folioProvisional, formatearFolio } from '../../../src/dominio/reglas-negocio/folios.js';
import { CONTRASENAS, contrasenaTemporalDesdeBytes, esContrasenaTemporalValida, longitudValida } from '../../../src/dominio/reglas-negocio/contrasenas.js';
import { SESION, sesionExpirada } from '../../../src/dominio/reglas-negocio/sesion.js';

test('6.18 folios de 6 dígitos por tipo y provisionales V-PEND-n', () => {
  assert.equal(formatearFolio('V', 1), 'V-000001');
  assert.equal(formatearFolio('AP', 123), 'AP-000123');
  assert.equal(formatearFolio('T', 1000000), 'T-1000000');
  assert.throws(() => formatearFolio('X', 1));
  assert.equal(folioProvisional(3), 'V-PEND-3');
  assert.ok(esFolioProvisional('V-PEND-3'));
  assert.ok(!esFolioProvisional('V-000003'));
  assert.ok(esFolio('AP-000001', 'AP'));
});

test('6.19 contraseñas: mínimo 6, temporales de 8 alfanuméricos, bcrypt costo 12', () => {
  assert.ok(!longitudValida('12345'));
  assert.ok(longitudValida('123456'));
  assert.ok(!longitudValida('x'.repeat(73)));
  assert.equal(CONTRASENAS.costoBcrypt, 12);
  const t = contrasenaTemporalDesdeBytes([0, 1, 2, 3, 250, 251, 252, 255]);
  assert.equal(t.length, 8);
  assert.ok(esContrasenaTemporalValida(t));
  assert.ok(!esContrasenaTemporalValida('abc-1234'));
});

test('6.20 la sesión expira tras 30 minutos sin actividad', () => {
  const inicio = '2026-12-13T10:00:00.000Z';
  assert.equal(SESION.nombreCookie, 'dd.sid');
  assert.ok(!sesionExpirada(inicio, '2026-12-13T10:30:00.000Z'));
  assert.ok(sesionExpirada(inicio, '2026-12-13T10:30:00.001Z'));
  assert.ok(sesionExpirada(null, inicio));
  assert.equal(SESION.intentosMaximos, 5);
});
