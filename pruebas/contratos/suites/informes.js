import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { conInfra, idsSemilla } from './_ayuda.js';

export default function (crearInfra) {
  describe('RepositorioInformes', () => {
    test('totales, ranking y corte de caja (ventas + anticipos) por periodo y sucursal', () =>
      conInfra(crearInfra, async ({ repos }) => {
        const { donDavid, herVaz } = await idsSemilla(repos);
        const p = (sku, nombre, talla, pares, precioUnitario) => ({ sku, nombre, talla, pares, precioUnitario });
        await repos.ventas.crear({ folio: 'V-000001', sucursalId: donDavid, usuarioId: 1, formaPago: 'Efectivo', partidas: [p('DD-1110', 'Bota Roper Piel Miel', 27, 1, 1299)], fecha: '2026-12-13T15:00:00Z' });
        await repos.ventas.crear({ folio: 'V-000002', sucursalId: herVaz, usuarioId: 1, formaPago: 'Efectivo', partidas: [p('DD-1045', 'Mocasín Piel Clásico', 25, 2, 899), p('DD-1110', 'Bota Roper Piel Miel', 28, 1, 1299)], fecha: '2026-12-13T16:00:00Z' });
        await repos.ventas.crear({ folio: 'V-000003', sucursalId: herVaz, usuarioId: 1, formaPago: 'Tarjeta de crédito', partidas: [p('DD-1301', 'Tenis', 25, 1, 749)], fecha: '2026-11-01T16:00:00Z' });
        await repos.anticipos.crear({ apartadoFolio: 'AP-000001', sucursalId: herVaz, usuarioId: 1, monto: 195, formaPago: 'Efectivo', fecha: '2026-12-13T17:00:00Z' });
        const hoy = { desde: '2026-12-13T06:00:00Z', hasta: '2026-12-14T06:00:00Z' };

        assert.deepEqual(await repos.informes.totalesVentas(hoy), { vendido: 4396, tickets: 2, pares: 4 });
        assert.deepEqual(await repos.informes.totalesVentas({ ...hoy, sucursalIds: [herVaz] }), { vendido: 3097, tickets: 1, pares: 3 });
        assert.deepEqual(await repos.informes.totalesVentas({}), { vendido: 5145, tickets: 3, pares: 5 });

        const ranking = await repos.informes.rankingProductos({ limite: 3 });
        assert.deepEqual(ranking.map((r) => [r.posicion, r.sku, r.pares, r.importe]), [
          [1, 'DD-1110', 2, 2598],
          [2, 'DD-1045', 2, 1798],
          [3, 'DD-1301', 1, 749],
        ]);
        assert.equal(ranking[0].marca, 'Yukon');

        const corte = await repos.informes.corteDeCaja({ ...hoy, sucursalIds: [herVaz] });
        assert.deepEqual(corte.filas.map((f) => [f.concepto, f.formaPago, f.tickets, f.total]), [
          ['Anticipo', 'Efectivo', 1, 195],
          ['Venta', 'Efectivo', 1, 3097],
        ]);
        assert.equal(corte.totalGeneral, 3292);
        assert.equal(corte.ticketsTotales, 2);
      }));

    test('stock crítico (1–3 pares por modelo y sucursal) y pares en apartado', () =>
      conInfra(crearInfra, async ({ repos }) => {
        const { donDavid, herVaz } = await idsSemilla(repos);
        assert.deepEqual(await repos.informes.stockCritico({}), [], 'la semilla no tiene stock crítico');
        await repos.existencias.descontar('DD-1202', donDavid, 23, 2); // Don David queda con 3 pares de DD-1202
        assert.deepEqual(await repos.informes.stockCritico({}), [{ sku: 'DD-1202', sucursalId: donDavid, pares: 3, nombre: 'Guarache Clásico Tiras Cruzadas', marca: 'Cheyenne' }]);
        assert.deepEqual(await repos.informes.stockCritico({ sucursalIds: [herVaz] }), []);

        const ap = (folio, estado, pares, fechaLimite) => ({ folio, clienteId: 9, sku: 'DD-1110', nombre: 'Bota', talla: 30, pares, sucursalId: herVaz, total: 1, anticipoSugerido: 1, estado, fechaSolicitud: '2026-12-01T00:00:00Z', fechaLimite });
        await repos.apartados.crear(ap('AP-000001', 'Confirmada', 1, '2026-12-31T00:00:00Z'));
        await repos.apartados.crear(ap('AP-000002', 'Apartado', 2, '2026-12-31T00:00:00Z'));
        await repos.apartados.crear(ap('AP-000003', 'Apartado', 4, '2026-12-01T00:00:00Z'));
        await repos.apartados.crear(ap('AP-000004', 'Registrada', 5, '2026-12-31T00:00:00Z'));
        assert.equal(await repos.informes.paresEnApartado({ ahora: '2026-12-13T12:00:00Z' }), 3);
        assert.equal(await repos.informes.paresEnApartado({ ahora: '2026-12-13T12:00:00Z', sucursalIds: [donDavid] }), 0);
      }));
  });
}
