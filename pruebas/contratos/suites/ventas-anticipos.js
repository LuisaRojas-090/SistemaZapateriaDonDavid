import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { conInfra, idsSemilla, rechazaCon, UUID } from './_ayuda.js';

export default function (crearInfra) {
  describe('RepositorioVentas y RepositorioAnticipos', () => {
    test('crear, obtener, buscar por idOperacion y listar por periodo y sucursal', () =>
      conInfra(crearInfra, async ({ repos }) => {
        const { donDavid, elInge } = await idsSemilla(repos);
        const partida = { sku: 'DD-1045', nombre: 'Mocasín Piel Clásico', talla: 25, pares: 2, precioUnitario: 899 };
        const v1 = await repos.ventas.crear({ folio: 'V-000001', sucursalId: donDavid, usuarioId: 1, formaPago: 'Efectivo', partidas: [partida], fecha: '2026-12-01T10:00:00Z', idOperacion: UUID(1) });
        assert.equal(v1.total, 1798);
        assert.equal(v1.partidas[0].subtotal, 1798);
        await repos.ventas.crear({ folio: 'V-000002', sucursalId: elInge, usuarioId: 3, formaPago: 'Transferencia', origen: 'Apartado', apartadoFolio: 'AP-000001', partidas: [partida], fecha: '2026-12-10T10:00:00Z' });
        assert.equal((await repos.ventas.obtener('V-000002')).origen, 'Apartado');
        assert.equal((await repos.ventas.buscarPorIdOperacion(UUID(1))).folio, 'V-000001');
        assert.equal(await repos.ventas.buscarPorIdOperacion(UUID(9)), null);
        assert.deepEqual((await repos.ventas.listar()).map((v) => v.folio), ['V-000002', 'V-000001'], 'más reciente primero');
        assert.deepEqual((await repos.ventas.listar({ desde: '2026-12-05T00:00:00Z' })).map((v) => v.folio), ['V-000002']);
        assert.deepEqual((await repos.ventas.listar({ hasta: '2026-12-10T10:00:00Z' })).map((v) => v.folio), ['V-000001'], 'hasta es exclusivo');
        assert.deepEqual((await repos.ventas.listar({ sucursalIds: [donDavid] })).map((v) => v.folio), ['V-000001']);
        assert.deepEqual((await repos.ventas.listar({ origen: 'Apartado' })).map((v) => v.folio), ['V-000002']);
        await rechazaCon(repos.ventas.crear({ folio: 'V-000001', sucursalId: donDavid, usuarioId: 1, partidas: [partida], fecha: new Date() }), 'conflicto');
      }));

    test('anticipos: id asignado y filtros', () =>
      conInfra(crearInfra, async ({ repos }) => {
        const { herVaz } = await idsSemilla(repos);
        const a = await repos.anticipos.crear({ apartadoFolio: 'AP-000001', sucursalId: herVaz, usuarioId: 1, monto: 195, formaPago: 'Efectivo', fecha: '2026-12-13T15:00:00Z' });
        assert.ok(a.id !== null && a.id !== undefined);
        await repos.anticipos.crear({ apartadoFolio: 'AP-000002', sucursalId: herVaz, usuarioId: 1, monto: 100.5, formaPago: 'Tarjeta de débito', fecha: '2026-12-12T15:00:00Z' });
        assert.deepEqual((await repos.anticipos.listar()).map((x) => x.apartadoFolio), ['AP-000001', 'AP-000002']);
        assert.equal((await repos.anticipos.listar({ apartadoFolio: 'AP-000002' }))[0].monto, 100.5);
        assert.equal((await repos.anticipos.listar({ desde: '2026-12-13T00:00:00Z' })).length, 1);
        assert.equal((await repos.anticipos.listar({ sucursalIds: [] })).length, 0);
      }));
  });
}
