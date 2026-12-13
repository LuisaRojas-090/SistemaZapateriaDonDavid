import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { conInfra, rechazaCon } from './_ayuda.js';

export default function (crearInfra) {
  describe('RepositorioProductos', () => {
    test('lista los 9 modelos de la semilla ordenados por SKU', () =>
      conInfra(crearInfra, async ({ repos }) => {
        const lista = await repos.productos.listar();
        assert.equal(lista.length, 9);
        assert.equal(lista[0].sku, 'DD-1045');
        const p = await repos.productos.obtener('dd-1110');
        assert.equal(p.nombre, 'Bota Roper Piel Miel');
        assert.equal(p.precio, 1299);
        assert.deepEqual([...p.tallas], [25, 26, 27, 28, 29, 30]);
        assert.deepEqual([...p.fotos], [null, null, null, null]);
        assert.equal(p.masVendidoSemilla, true);
        assert.equal((await repos.productos.listar({ skus: ['dd-1110', 'DD-1301'] })).length, 2);
      }));

    test('SKU único; actualizar no cambia el SKU', () =>
      conInfra(crearInfra, async ({ repos }) => {
        await rechazaCon(repos.productos.crear({ sku: 'dd-1110', nombre: 'Copia', precio: 1 }), 'conflicto', (e) => assert.ok(e.campos.sku));
        const nuevo = await repos.productos.crear({ sku: 'DD-2000', nombre: 'Nueva', marca: 'Yukon', categoria: 'Vaquera', genero: 'Dama', precio: 999.5, tallas: [24, 25] });
        assert.equal(nuevo.precio, 999.5);
        const cambiado = await repos.productos.actualizar('dd-2000', { sku: 'OTRO', precio: 1099, fotos: ['/fotos/a.jpg'] });
        assert.equal(cambiado.sku, 'DD-2000');
        assert.equal(cambiado.precio, 1099);
        assert.equal(cambiado.fotos[0], '/fotos/a.jpg');
        assert.equal(await repos.productos.obtener('NO-EXISTE'), null);
        await rechazaCon(repos.productos.actualizar('NO-EXISTE', {}), 'no_encontrado');
      }));
  });
}
