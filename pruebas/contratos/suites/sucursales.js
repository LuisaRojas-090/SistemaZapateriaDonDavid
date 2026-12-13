import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { conInfra, idsSemilla, rechazaCon } from './_ayuda.js';

export default function (crearInfra) {
  describe('RepositorioSucursales', () => {
    test('lista la semilla: 3 sucursales, la principal primero, normalizadas y congeladas', () =>
      conInfra(crearInfra, async ({ repos }) => {
        const lista = await repos.sucursales.listar();
        assert.deepEqual(lista.map((s) => s.nombre), ['Don David', 'El Inge', 'Her-Vaz']);
        assert.equal(lista.filter((s) => s.principal).length, 1);
        assert.ok(lista.every((s) => s.activa && Object.isFrozen(s)));
      }));

    test('nombre único sin distinguir mayúsculas al crear y al renombrar', () =>
      conInfra(crearInfra, async ({ repos }) => {
        await rechazaCon(repos.sucursales.crear({ nombre: 'don david' }), 'conflicto', (e) => assert.equal(e.campos.nombre, 'Esa sucursal ya existe.'));
        await rechazaCon(repos.sucursales.crear({ nombre: '  EL   INGE ' }), 'conflicto');
        const nueva = await repos.sucursales.crear({ nombre: 'Centro', whatsapp: '4181234567' });
        assert.ok(nueva.id !== null && nueva.id !== undefined);
        assert.equal(nueva.activa, true);
        assert.equal(nueva.principal, false);
        await rechazaCon(repos.sucursales.actualizar(nueva.id, { nombre: 'HER-VAZ' }), 'conflicto');
        assert.equal((await repos.sucursales.buscarPorNombre('CENTRO')).id, nueva.id);
      }));

    test('actualiza activa y whatsapp; filtra activas; inexistente → no_encontrado', () =>
      conInfra(crearInfra, async ({ repos }) => {
        const { elInge } = await idsSemilla(repos);
        const cambiada = await repos.sucursales.actualizar(elInge, { activa: false, whatsapp: '418 555 1234' });
        assert.equal(cambiada.activa, false);
        assert.equal(cambiada.whatsapp, '4185551234');
        assert.deepEqual((await repos.sucursales.listar({ activas: true })).map((s) => s.nombre), ['Don David', 'Her-Vaz']);
        assert.equal((await repos.sucursales.obtener(elInge)).activa, false);
        assert.equal(await repos.sucursales.obtener(999999), null);
        await rechazaCon(repos.sucursales.actualizar(999999, { activa: true }), 'no_encontrado');
      }));
  });
}
