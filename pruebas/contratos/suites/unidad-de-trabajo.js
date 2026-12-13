import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { conInfra, idsSemilla, rechazaCon } from './_ayuda.js';

const autor = { usuarioId: 1, usuario: 'admin', nombre: 'Administrador', rol: 'admin', sucursalBase: 'Todas' };

export default function (crearInfra) {
  describe('UnidadDeTrabajo', () => {
    test('devuelve el resultado y confirma todos los cambios', () =>
      conInfra(crearInfra, async ({ repos, unidadDeTrabajo }) => {
        const { herVaz } = await idsSemilla(repos);
        const r = await unidadDeTrabajo.ejecutar(async (tx) => {
          const n = await tx.folios.siguiente('V');
          await tx.existencias.descontar('DD-1110', herVaz, 30, 1);
          return n;
        });
        assert.equal(r, 1);
        assert.equal((await repos.existencias.obtener('DD-1110', herVaz, 30)).pares, 2);
        assert.equal(await repos.folios.actual('V'), 1);
      }));

    test('si falla la última operación se revierte todo (existencias, folios, movimientos, ventas)', () =>
      conInfra(crearInfra, async ({ repos, unidadDeTrabajo }) => {
        const { herVaz } = await idsSemilla(repos);
        await rechazaCon(
          unidadDeTrabajo.ejecutar(async (tx) => {
            const n = await tx.folios.siguiente('V');
            await tx.existencias.descontar('DD-1110', herVaz, 30, 2);
            await tx.ventas.crear({ folio: `V-${String(n).padStart(6, '0')}`, sucursalId: herVaz, usuarioId: 1, partidas: [{ sku: 'DD-1110', nombre: 'Bota', talla: 30, pares: 2, precioUnitario: 1299 }], fecha: new Date() });
            await tx.movimientos.registrar({ ...autor, tipo: 'Venta', sucursalId: herVaz, motivo: 'Venta en mostrador', fecha: new Date() });
            await tx.existencias.descontar('DD-1110', herVaz, 30, 5); // no alcanza
          }),
          'conflicto',
        );
        assert.equal((await repos.existencias.obtener('DD-1110', herVaz, 30)).pares, 3);
        assert.equal(await repos.folios.actual('V'), 0, 'el folio no se consume');
        assert.equal((await repos.ventas.listar()).length, 0);
        assert.equal((await repos.movimientos.listar()).total, 0);
      }));

    test('dos unidades simultáneas por el último par: una se aplica y la otra recibe conflicto', () =>
      conInfra(crearInfra, async ({ repos, unidadDeTrabajo }) => {
        const { herVaz } = await idsSemilla(repos);
        await repos.existencias.fijar('DD-1110', herVaz, 30, 1);
        const vender = () =>
          unidadDeTrabajo.ejecutar(async (tx) => {
            const n = await tx.folios.siguiente('V');
            await tx.existencias.descontar('DD-1110', herVaz, 30, 1);
            return tx.ventas.crear({ folio: `V-${String(n).padStart(6, '0')}`, sucursalId: herVaz, usuarioId: 1, partidas: [{ sku: 'DD-1110', nombre: 'Bota', talla: 30, pares: 1, precioUnitario: 1299 }], fecha: new Date() });
          });
        const r = await Promise.allSettled([vender(), vender()]);
        assert.equal(r.filter((x) => x.status === 'fulfilled').length, 1);
        assert.equal(r.find((x) => x.status === 'rejected').reason.tipo, 'conflicto');
        assert.equal((await repos.existencias.obtener('DD-1110', herVaz, 30)).pares, 0);
        assert.deepEqual((await repos.ventas.listar()).map((v) => v.folio), ['V-000001'], 'folios sin huecos');
      }));

    test('una unidad anidada reutiliza la externa (y se revierte con ella)', () =>
      conInfra(crearInfra, async ({ repos, unidadDeTrabajo }) => {
        const { herVaz } = await idsSemilla(repos);
        await rechazaCon(
          unidadDeTrabajo.ejecutar(async (tx) => {
            await unidadDeTrabajo.ejecutar(async (tx2) => tx2.existencias.descontar('DD-1110', herVaz, 30, 1));
            throw Object.assign(new Error('falla'), { tipo: 'interno' });
          }),
          'interno',
        );
        assert.equal((await repos.existencias.obtener('DD-1110', herVaz, 30)).pares, 3);
      }));
  });
}
