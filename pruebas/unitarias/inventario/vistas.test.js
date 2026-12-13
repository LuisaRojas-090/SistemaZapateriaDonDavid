// Modelo de vista de K2 (agente 08): ?nuevo=1&suc=, textos de confirmación literales de K2.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { abrirAlta, rellenar, textoDesmarcadas, textoEliminar } from '../../../src/presentacion/modulos/inventario/modelos-vista.js';

const MANEJABLES = [{ id: 1, nombre: 'Don David' }, { id: 3, nombre: 'Her-Vaz' }];

test('?nuevo=1&suc=: por nombre (sin acentos/mayúsculas) o id, solo si la maneja', () => {
  assert.deepEqual(abrirAlta({}, MANEJABLES), { abrir: false, sucursalId: null });
  assert.deepEqual(abrirAlta({ nuevo: '1' }, MANEJABLES), { abrir: true, sucursalId: null });
  assert.deepEqual(abrirAlta({ nuevo: '1', suc: 'HER-VAZ' }, MANEJABLES), { abrir: true, sucursalId: 3 });
  assert.deepEqual(abrirAlta({ nuevo: '1', suc: '1' }, MANEJABLES), { abrir: true, sucursalId: 1 });
  assert.deepEqual(abrirAlta({ nuevo: '1', suc: 'El Inge' }, MANEJABLES), { abrir: true, sucursalId: null });
  assert.deepEqual(abrirAlta({ nuevo: '0', suc: 'Her-Vaz' }, MANEJABLES), { abrir: false, sucursalId: null });
});

test('textos de confirmación de K2', () => {
  assert.equal(textoDesmarcadas(['Her-Vaz', 'El Inge']), 'Se darán de baja las existencias en: Her-Vaz, El Inge. ¿Continuar?');
  assert.equal(
    textoEliminar('Bota Roper', ['Don David', 'Her-Vaz']),
    '¿Dar de baja todas las existencias de Bota Roper en Don David, Her-Vaz? El modelo seguirá en el catálogo como agotado. Para quitarlo de una sola sucursal usa Editar y desmárcala.',
  );
  assert.equal(rellenar('{a}-{b}-{c}', { a: 1, b: 'x' }), '1-x-');
});
