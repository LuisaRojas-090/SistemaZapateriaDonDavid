import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../../../src/dominio/reglas-negocio/clientes.js';
import { normalizarCliente } from '../../../src/dominio/entidades/cliente.js';

const ahora = '2026-02-01T00:00:00.000Z';

test('6.7 con 2 incumplimientos activos el cliente queda bloqueado con su motivo', () => {
  const uno = normalizarCliente({ usuarioId: 1, incumplimientos: ['AP-000001'] });
  assert.equal(C.incumplimientosActivos(uno), 1);
  assert.ok(!C.debeBloquear(uno));
  const cambios = C.registrarIncumplimiento(uno, 'AP-000002', ahora);
  assert.deepEqual(cambios, {
    incumplimientos: ['AP-000001', 'AP-000002'],
    bloqueado: true,
    bloqueadoDesde: ahora,
    motivoBloqueo: '2 apartados vencidos sin recoger (AP-000001, AP-000002)',
  });
  assert.equal(C.textoIncumplimientos(normalizarCliente({ ...uno, ...cambios })), 'Incumplimientos activos 2/2');
});

test('6.7 un folio cuenta una sola vez', () => {
  const uno = normalizarCliente({ usuarioId: 1, incumplimientos: ['AP-000001'] });
  assert.deepEqual(C.registrarIncumplimiento(uno, 'AP-000001', ahora), { incumplimientos: ['AP-000001'] });
});

test('6.7 desbloquear: la base absorbe los incumplimientos y el historial se conserva', () => {
  const bloqueado = normalizarCliente({ usuarioId: 1, incumplimientos: ['AP-1', 'AP-2'], bloqueado: true, motivoBloqueo: 'x', bloqueadoDesde: ahora });
  const d = C.desbloquear(bloqueado);
  assert.deepEqual(d, { bloqueado: false, bloqueadoDesde: null, motivoBloqueo: '', incumplimientosBase: 2 });
  const libre = normalizarCliente({ ...bloqueado, ...d });
  assert.equal(C.incumplimientosActivos(libre), 0);
  assert.deepEqual(libre.incumplimientos, ['AP-1', 'AP-2']);
  const otro = C.registrarIncumplimiento(libre, 'AP-3', ahora);
  assert.equal(otro.bloqueado, undefined, 'un incumplimiento nuevo tras desbloquear no bloquea');
  const dos = C.registrarIncumplimiento(normalizarCliente({ ...libre, ...otro }), 'AP-4', ahora);
  assert.equal(dos.motivoBloqueo, '2 apartados vencidos sin recoger (AP-3, AP-4)');
});
