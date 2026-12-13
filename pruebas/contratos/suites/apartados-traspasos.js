import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { conInfra, idsSemilla, rechazaCon } from './_ayuda.js';

const apartado = (folio, extra) => ({
  folio,
  clienteId: 50,
  sku: 'DD-1110',
  nombre: 'Bota Roper Piel Miel',
  talla: 30,
  pares: 1,
  total: 1299,
  anticipoSugerido: 195,
  estado: 'Registrada',
  fechaSolicitud: '2026-12-01T10:00:00Z',
  fechaLimite: '2026-12-31T10:00:00Z',
  historial: [{ fecha: '2026-12-01T10:00:00Z', usuario: 'ana', accion: 'Solicitud registrada' }],
  ...extra,
});

export default function (crearInfra) {
  describe('RepositorioApartados y RepositorioTraspasos', () => {
    test('apartados: crear, actualizar historial y listar por cliente, sucursal y estado', () =>
      conInfra(crearInfra, async ({ repos }) => {
        const { herVaz, donDavid } = await idsSemilla(repos);
        await repos.apartados.crear(apartado('AP-000001', { sucursalId: herVaz }));
        await repos.apartados.crear(apartado('AP-000002', { sucursalId: donDavid, clienteId: 51, fechaSolicitud: '2026-12-02T10:00:00Z' }));
        await rechazaCon(repos.apartados.crear(apartado('AP-000001', { sucursalId: herVaz })), 'conflicto');
        const previo = await repos.apartados.obtener('AP-000001');
        const nuevo = await repos.apartados.actualizar('AP-000001', {
          estado: 'Apartado',
          anticipoPagado: 195,
          paresSeparados: true,
          historial: [...previo.historial, { fecha: '2026-12-02T11:00:00Z', usuario: 'vendedor', accion: 'Anticipo' }],
        });
        assert.equal(nuevo.estado, 'Apartado');
        assert.equal(nuevo.historial.length, 2);
        assert.deepEqual((await repos.apartados.listar()).map((a) => a.folio), ['AP-000002', 'AP-000001']);
        assert.deepEqual((await repos.apartados.listar({ clienteId: 50 })).map((a) => a.folio), ['AP-000001']);
        assert.deepEqual((await repos.apartados.listar({ sucursalIds: [donDavid] })).map((a) => a.folio), ['AP-000002']);
        assert.deepEqual((await repos.apartados.listar({ estados: ['Apartado'] })).map((a) => a.folio), ['AP-000001']);
        await rechazaCon(repos.apartados.actualizar('AP-999999', {}), 'no_encontrado');
        assert.equal(await repos.apartados.obtener('AP-999999'), null);
      }));

    test('traspasos: crear, cambiar estado con firma y listar por origen o destino', () =>
      conInfra(crearInfra, async ({ repos }) => {
        const { donDavid, herVaz, elInge } = await idsSemilla(repos);
        const firma = { usuario: 'admin', nombre: 'Administrador', sucursalBase: 'Todas', fecha: '2026-12-13T10:00:00Z' };
        const t = await repos.traspasos.crear({ folio: 'T-000001', origenId: donDavid, destinoId: herVaz, sku: 'DD-1110', nombre: 'Bota', talla: 27, pares: 2, nota: 'lo lleva Pedro', envio: firma });
        assert.equal(t.estado, 'En tránsito');
        assert.equal(t.recepcion, null);
        await repos.traspasos.crear({ folio: 'T-000002', origenId: elInge, destinoId: donDavid, sku: 'DD-1045', nombre: 'Mocasín', talla: 26, pares: 1, envio: firma });
        const r = await repos.traspasos.actualizar('T-000001', { estado: 'Recibido', recepcion: { ...firma, usuario: 'vendedor' } });
        assert.equal(r.recepcion.usuario, 'vendedor');
        assert.deepEqual((await repos.traspasos.listar()).map((x) => x.folio), ['T-000002', 'T-000001']);
        assert.deepEqual((await repos.traspasos.listar({ sucursalIds: [herVaz] })).map((x) => x.folio), ['T-000001']);
        assert.deepEqual((await repos.traspasos.listar({ sucursalIds: [donDavid] })).length, 2);
        assert.deepEqual((await repos.traspasos.listar({ estado: 'En tránsito' })).map((x) => x.folio), ['T-000002']);
        await rechazaCon(repos.traspasos.crear({ folio: 'T-000001', origenId: donDavid, destinoId: herVaz, sku: 'X', talla: 1, pares: 1 }), 'conflicto');
        await rechazaCon(repos.traspasos.actualizar('T-999999', {}), 'no_encontrado');
      }));
  });
}
