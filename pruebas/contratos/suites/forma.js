import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { faltantes } from '../../../src/aplicacion/puertos/index.js';
import { conInfra } from './_ayuda.js';

export default function (crearInfra) {
  describe('Forma de la infraestructura', () => {
    test('implementa todos los métodos de todos los puertos', () =>
      conInfra(crearInfra, async (infra) => {
        assert.deepEqual(faltantes(infra), []);
      }));

    test('la bitácora es de solo inserción (sin actualizar ni eliminar)', () =>
      conInfra(crearInfra, async ({ repos }) => {
        assert.equal(repos.movimientos.actualizar, undefined);
        assert.equal(repos.movimientos.eliminar, undefined);
      }));
  });
}
