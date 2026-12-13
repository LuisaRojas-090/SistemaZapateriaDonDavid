import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MENSAJES, mensaje } from '../../../src/dominio/mensajes.js';
import {
  ErrorConflicto,
  ErrorDemasiadasPeticiones,
  ErrorNegocio,
  ErrorNoAutenticado,
  ErrorNoEncontrado,
  ErrorSesionExpirada,
  ErrorSinPermiso,
  ErrorValidacion,
  TIPOS_ERROR,
} from '../../../src/dominio/errores.js';

test('mensaje() sustituye los datos y respeta el signo de pesos', () => {
  assert.equal(mensaje('M-AP-03', { min: '130' }), 'El anticipo mínimo es $130 (10% del total).');
  assert.equal(mensaje('M-AP-04', { sucursal: 'Her-Vaz' }), 'No hay existencia suficiente de esa talla en Her-Vaz.');
  assert.equal(mensaje('M-GEN-02', { min: 3 }), 'Debe tener al menos 3 caracteres.');
  assert.equal(mensaje('M-NO-EXISTE'), 'M-NO-EXISTE');
});

test('la §10 completa está en MENSAJES', () => {
  const codigos = ['M-GEN-01', 'M-GEN-06', 'M-AUT-01', 'M-AUT-10', 'M-AP-01', 'M-AP-08', 'M-PR-01', 'M-PR-09', 'M-VE-01', 'M-VE-02', 'M-TR-01', 'M-TR-05', 'M-SU-01', 'M-SU-03', 'M-EM-01', 'M-EM-03', 'M-PERM-01'];
  for (const c of codigos) assert.ok(MENSAJES[c], c);
});

test('cada error de negocio tiene su tipo y código HTTP de la §11', () => {
  const casos = [
    [new ErrorValidacion({ usuario: 'x' }), 'validacion', 400],
    [new ErrorNoAutenticado(), 'no_autenticado', 401],
    [new ErrorSesionExpirada(), 'sesion_expirada', 401],
    [new ErrorSinPermiso(), 'sin_permiso', 403],
    [new ErrorNoEncontrado(), 'no_encontrado', 404],
    [new ErrorConflicto('M-VE-02', { modelo: 'Bota', t: 27 }), 'conflicto', 409],
    [new ErrorDemasiadasPeticiones(), 'demasiadas_peticiones', 429],
  ];
  for (const [error, tipo, http] of casos) {
    assert.ok(error instanceof ErrorNegocio);
    assert.equal(error.tipo, tipo);
    assert.equal(error.estadoHttp, http);
    assert.equal(TIPOS_ERROR[tipo], http);
  }
});

test('aJSON() produce el formato { error: { tipo, mensaje, campos } }', () => {
  const e = new ErrorValidacion({ telefono: mensaje('M-AUT-05') });
  assert.deepEqual(e.aJSON(), { error: { tipo: 'validacion', mensaje: 'El teléfono debe tener 10 dígitos.', campos: { telefono: 'El teléfono debe tener 10 dígitos.' } } });
  const c = new ErrorConflicto('M-VE-02', { modelo: 'Bota Roper', t: 30 });
  assert.equal(c.mensaje, 'Ya no hay existencia suficiente de Bota Roper talla 30.');
  assert.equal(c.codigo, 'M-VE-02');
  assert.equal(new ErrorSinPermiso().mensaje, 'No tienes permiso para realizar esta acción.');
  assert.equal(new ErrorSesionExpirada().mensaje, 'Tu sesión expiró por inactividad. Inicia sesión de nuevo.');
});
