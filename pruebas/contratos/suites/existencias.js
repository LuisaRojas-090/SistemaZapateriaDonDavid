import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { conInfra, idsSemilla, rechazaCon } from './_ayuda.js';

export default function (crearInfra) {
  describe('RepositorioExistencias', () => {
    test('existencias de la semilla por (sku, sucursal, talla)', () =>
      conInfra(crearInfra, async ({ repos }) => {
        const { herVaz, elInge } = await idsSemilla(repos);
        assert.equal((await repos.existencias.obtener('DD-1110', herVaz, 30)).pares, 3);
        assert.equal(await repos.existencias.obtener('DD-1110', herVaz, 29), null);
        const deModelo = await repos.existencias.listar({ sku: 'dd-1110' });
        assert.equal(deModelo.reduce((s, e) => s + e.pares, 0), 5 + 6 + 5 + 6 + 7 + 8 + 8 + 3);
        assert.equal((await repos.existencias.listar({ sucursalId: elInge, sku: 'DD-1110' })).length, 4);
        assert.equal((await repos.existencias.listar({ skus: ['DD-1130'] })).length, 0, 'DD-1130 está agotado');
      }));

    test('descontar es atómico: si no alcanza lanza conflicto y no cambia nada', () =>
      conInfra(crearInfra, async ({ repos }) => {
        const { herVaz } = await idsSemilla(repos);
        assert.equal((await repos.existencias.descontar('DD-1110', herVaz, 30, 2)).pares, 1);
        await rechazaCon(repos.existencias.descontar('DD-1110', herVaz, 30, 2), 'conflicto', (e) => assert.equal(e.datos.disponibles, 1));
        assert.equal((await repos.existencias.obtener('DD-1110', herVaz, 30)).pares, 1);
        await rechazaCon(repos.existencias.descontar('DD-1110', herVaz, 29, 1), 'conflicto'); // sin fila = 0 pares
        await rechazaCon(repos.existencias.descontar('DD-1110', herVaz, 30, 0), 'validacion');
      }));

    test('dos descuentos simultáneos del último par: uno se aplica, el otro recibe conflicto (sin negativos)', () =>
      conInfra(crearInfra, async ({ repos }) => {
        const { herVaz } = await idsSemilla(repos);
        await repos.existencias.fijar('DD-1110', herVaz, 30, 1);
        const resultados = await Promise.allSettled([
          repos.existencias.descontar('DD-1110', herVaz, 30, 1),
          repos.existencias.descontar('DD-1110', herVaz, 30, 1),
        ]);
        assert.equal(resultados.filter((r) => r.status === 'fulfilled').length, 1);
        assert.equal(resultados.filter((r) => r.status === 'rejected' && r.reason.tipo === 'conflicto').length, 1);
        assert.equal((await repos.existencias.obtener('DD-1110', herVaz, 30)).pares, 0);
      }));

    test('fijar (0 conserva la fila), sumar (crea la fila) y nunca negativos', () =>
      conInfra(crearInfra, async ({ repos }) => {
        const { donDavid } = await idsSemilla(repos);
        assert.equal((await repos.existencias.fijar('DD-1110', donDavid, 27, 0)).pares, 0);
        assert.equal((await repos.existencias.obtener('DD-1110', donDavid, 27)).pares, 0);
        assert.equal((await repos.existencias.listar({ sku: 'DD-1110', sucursalId: donDavid, conPares: true })).length, 1);
        assert.equal((await repos.existencias.sumar('DD-1110', donDavid, 31, 2)).pares, 2);
        assert.equal((await repos.existencias.sumar('DD-1110', donDavid, 31, 3)).pares, 5);
        await rechazaCon(repos.existencias.fijar('DD-1110', donDavid, 27, -1), 'validacion');
        await rechazaCon(repos.existencias.sumar('DD-1110', donDavid, 27, 0), 'validacion');
      }));
  });
}
