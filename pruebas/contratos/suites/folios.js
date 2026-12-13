import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { conInfra } from './_ayuda.js';

export default function (crearInfra) {
  describe('RepositorioFolios', () => {
    test('consecutivos e independientes por tipo', () =>
      conInfra(crearInfra, async ({ repos }) => {
        assert.equal(await repos.folios.actual('AP'), 0);
        assert.deepEqual([await repos.folios.siguiente('V'), await repos.folios.siguiente('V'), await repos.folios.siguiente('AP')], [1, 2, 1]);
        assert.equal(await repos.folios.actual('V'), 2);
        assert.equal(await repos.folios.actual('T'), 0);
      }));

    test('sin repetir ni saltar aun con 20 peticiones simultáneas', () =>
      conInfra(crearInfra, async ({ repos }) => {
        const numeros = await Promise.all(Array.from({ length: 20 }, () => repos.folios.siguiente('T')));
        assert.deepEqual([...numeros].sort((a, b) => a - b), Array.from({ length: 20 }, (_, i) => i + 1));
      }));
  });
}
