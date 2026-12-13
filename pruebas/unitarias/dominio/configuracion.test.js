import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { CATEGORIAS, CONFIGURACION, GENEROS, MARCAS_SEMILLA } from '../../../src/dominio/reglas-negocio/configuracion.js';

const semilla = JSON.parse(fs.readFileSync(new URL('../../../docs/datos-semilla.json', import.meta.url), 'utf8'));

test('configuracion.js coincide con datos-semilla.json → configuracion', () => {
  assert.deepEqual({ ...CONFIGURACION }, semilla.configuracion);
});

test('catálogos (categorías, géneros, marcas) coinciden con la semilla', () => {
  assert.deepEqual([...CATEGORIAS], semilla.categorias);
  assert.deepEqual([...GENEROS], semilla.generos);
  assert.deepEqual([...MARCAS_SEMILLA], semilla.marcas);
});
