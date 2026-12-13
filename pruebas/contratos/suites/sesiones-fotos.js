import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { conInfra } from './_ayuda.js';

export default function (crearInfra) {
  describe('RepositorioSesiones y AlmacenFotos', () => {
    test('revocar sesiones de un usuario devuelve cuántas se revocaron', () =>
      conInfra(crearInfra, async ({ repos }) => {
        const n = await repos.sesiones.revocarDeUsuario(1);
        assert.ok(Number.isInteger(n) && n >= 0);
      }));

    test('guardar una foto devuelve su URL pública y eliminar la borra (ignora URLs ajenas)', () =>
      conInfra(crearInfra, async ({ almacenFotos }) => {
        const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10]);
        const url = await almacenFotos.guardar({ sku: 'DD-1110', ranura: 0, contenido: jpeg, tipoMime: 'image/jpeg' });
        assert.match(url, /^\/fotos\/DD-1110-0-.+\.jpg$/);
        await almacenFotos.eliminar(url);
        await almacenFotos.eliminar('/otra/ruta.jpg');
        await almacenFotos.eliminar('/fotos/../../package.json');
      }));
  });
}
