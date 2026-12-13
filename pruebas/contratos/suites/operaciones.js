import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { ejecutarIdempotente } from '../../../src/aplicacion/comun/unidad-de-trabajo.js';
import { ErrorConflicto } from '../../../src/dominio/errores.js';
import { conInfra, idsSemilla, rechazaCon, UUID } from './_ayuda.js';

const reloj = { ahora: () => new Date('2026-12-13T12:00:00Z') };

export default function (crearInfra) {
  describe('RepositorioOperaciones (idempotencia)', () => {
    test('registrar y obtener; el idOperacion no se repite', () =>
      conInfra(crearInfra, async ({ repos }) => {
        const op = await repos.operaciones.registrar({ idOperacion: UUID(1).toUpperCase(), tipo: 'venta', usuarioId: 3, recibidaEn: '2026-12-13T12:00:00Z', resultado: 'aplicada', detalle: { folio: 'V-000001' } });
        assert.equal(op.idOperacion, UUID(1));
        assert.deepEqual((await repos.operaciones.obtener(UUID(1).toUpperCase())).detalle, { folio: 'V-000001' });
        assert.equal(await repos.operaciones.obtener(UUID(2)), null);
        await rechazaCon(repos.operaciones.registrar({ idOperacion: UUID(1), tipo: 'venta', usuarioId: 3, resultado: 'aplicada' }), 'conflicto');
      }));

    test('la misma operación enviada dos veces se aplica una sola vez', () =>
      conInfra(crearInfra, async (infra) => {
        const { herVaz } = await idsSemilla(infra.repos);
        const contenedor = { ...infra, reloj };
        let ejecuciones = 0;
        const trabajo = async (tx) => {
          ejecuciones += 1;
          await tx.existencias.descontar('DD-1110', herVaz, 30, 1);
          return { folio: 'V-000001' };
        };
        const op = { idOperacion: UUID(7), tipo: 'venta', usuarioId: 3 };
        const primera = await ejecutarIdempotente(contenedor, op, trabajo);
        const segunda = await ejecutarIdempotente(contenedor, op, trabajo);
        assert.deepEqual(primera, { repetida: false, resultado: 'aplicada', detalle: { folio: 'V-000001' } });
        assert.deepEqual(segunda, { repetida: true, resultado: 'aplicada', detalle: { folio: 'V-000001' } });
        assert.equal(ejecuciones, 1);
        assert.equal((await infra.repos.existencias.obtener('DD-1110', herVaz, 30)).pares, 2);
      }));

    test('una operación rechazada se guarda como rechazada y no deja cambios', () =>
      conInfra(crearInfra, async (infra) => {
        const { herVaz } = await idsSemilla(infra.repos);
        const contenedor = { ...infra, reloj };
        const op = { idOperacion: UUID(8), tipo: 'venta', usuarioId: 3 };
        const trabajo = async (tx) => {
          await tx.existencias.descontar('DD-1110', herVaz, 30, 1);
          throw new ErrorConflicto('M-VE-02', { modelo: 'Bota Roper Piel Miel', t: 30 });
        };
        await rechazaCon(ejecutarIdempotente(contenedor, op, trabajo), 'conflicto');
        assert.equal((await infra.repos.existencias.obtener('DD-1110', herVaz, 30)).pares, 3);
        const guardada = await infra.repos.operaciones.obtener(UUID(8));
        assert.equal(guardada.resultado, 'rechazada');
        assert.equal(guardada.detalle.mensaje, 'Ya no hay existencia suficiente de Bota Roper Piel Miel talla 30.');
        const reenvio = await ejecutarIdempotente(contenedor, op, trabajo);
        assert.equal(reenvio.resultado, 'rechazada');
        assert.equal(reenvio.error.tipo, 'conflicto');
        await rechazaCon(ejecutarIdempotente(contenedor, { ...op, idOperacion: 'no-uuid' }, trabajo), 'validacion');
      }));
  });
}
