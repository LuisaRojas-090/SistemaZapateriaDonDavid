import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as V from '../../../src/dominio/reglas-negocio/ventas.js';
import * as T from '../../../src/dominio/reglas-negocio/traspasos.js';
import { ErrorConflicto } from '../../../src/dominio/errores.js';

const productos = [
  { sku: 'DD-1110', nombre: 'Bota Roper Piel Miel', precio: 1299 },
  { sku: 'DD-1201', nombre: 'Guarache Tradicional Bordado', precio: 650 },
];

test('K3 partidas: agrupa mismo SKU y talla y calcula el total', () => {
  const partidas = V.construirPartidas(
    [{ sku: 'dd-1110', talla: 27, pares: 1 }, { sku: 'DD-1110', talla: 27, pares: 1 }, { sku: 'DD-1201', talla: 23, pares: 1 }],
    productos,
  );
  assert.deepEqual(partidas, [
    { sku: 'DD-1110', nombre: 'Bota Roper Piel Miel', talla: 27, pares: 2, precioUnitario: 1299, subtotal: 2598 },
    { sku: 'DD-1201', nombre: 'Guarache Tradicional Bordado', talla: 23, pares: 1, precioUnitario: 650, subtotal: 650 },
  ]);
  assert.equal(V.totalTicket(partidas), 3248);
  assert.equal(V.totalTicket([{ precioUnitario: 0.1, pares: 3 }]), 0.3);
});

test('K3 M-VE-01 ticket vacío y M-VE-02 existencia insuficiente', () => {
  assert.deepEqual(V.validarTicketContraExistencias([], []).errores.map((e) => e.codigo), ['M-VE-01']);
  const ex = [{ sku: 'DD-1110', talla: 27, pares: 1 }];
  const r = V.validarTicketContraExistencias([{ sku: 'DD-1110', nombre: 'Bota Roper Piel Miel', talla: 27, pares: 2 }], ex);
  assert.equal(r.valido, false);
  assert.equal(r.errores[0].mensaje, 'Ya no hay existencia suficiente de Bota Roper Piel Miel talla 27.');
  assert.ok(V.validarTicketContraExistencias([{ sku: 'DD-1110', talla: 27, pares: 1 }], ex).valido);
  assert.deepEqual(V.disponiblesConTicket([{ sku: 'A', talla: 25, pares: 2 }, { sku: 'A', talla: 26, pares: 1 }], [{ sku: 'A', talla: 26, pares: 1 }], 'A'), [{ talla: 25, disponibles: 2 }]);
});

const sucursales = [
  { id: 1, nombre: 'Don David', activa: true },
  { id: 2, nombre: 'El Inge', activa: true },
  { id: 3, nombre: 'Her-Vaz', activa: true },
  { id: 4, nombre: 'Cerrada', activa: false },
];

test('6.11 validar envío: destino activo y distinto, pares ≤ existencia del origen', () => {
  const ok = { origenId: 1, destinoId: 3, sku: 'DD-1110', talla: 27, pares: 2 };
  assert.ok(T.validarEnvio(ok, { sucursales, existenciaOrigen: 5 }).valido);
  assert.equal(T.validarEnvio({ ...ok, destinoId: '' }, { sucursales, existenciaOrigen: 5 }).campos.destino, 'Elige la sucursal destino.');
  assert.equal(T.validarEnvio({ ...ok, destinoId: 4 }, { sucursales, existenciaOrigen: 5 }).campos.destino, 'Elige la sucursal destino.');
  assert.equal(T.validarEnvio({ ...ok, destinoId: 1 }, { sucursales, existenciaOrigen: 5 }).campos.destino, 'El destino debe ser distinto al origen.');
  assert.equal(T.validarEnvio(ok, { sucursales, existenciaOrigen: 0 }).campos.sku, 'Elige modelo y talla con existencia.');
  assert.equal(T.validarEnvio({ ...ok, pares: 0 }, { sucursales, existenciaOrigen: 5 }).campos.pares, 'La cantidad debe ser al menos 1.');
  assert.equal(T.validarEnvio({ ...ok, pares: 6 }, { sucursales, existenciaOrigen: 5 }).campos.pares, 'Solo hay 5 par(es) de esa talla en Don David.');
});

test('6.11 / 4.2 recibir (destino) y cancelar (origen)', () => {
  const t = { folio: 'T-000001', origenId: 1, destinoId: 3, estado: 'En tránsito' };
  const vendedor = { rol: 'vendedor' };
  assert.ok(T.puedeRecibir(t, { rol: 'admin' }, null));
  assert.ok(!T.puedeRecibir(t, vendedor, { id: 2 }), 'El Inge no recibe');
  assert.ok(T.puedeRecibir(t, vendedor, { id: 3 }), 'trabajando en Her-Vaz sí');
  assert.ok(T.puedeCancelar(t, vendedor, 1));
  assert.ok(!T.puedeCancelar(t, vendedor, 3));
  assert.ok(!T.puedeRecibir({ ...t, estado: 'Recibido' }, { rol: 'admin' }, null));
  assert.ok(!T.puedeRecibir(t, { rol: 'cliente' }, 3));
  assert.throws(() => T.verificarEnTransito({ ...t, estado: 'Cancelado' }), ErrorConflicto);
  assert.deepEqual(T.firma({ usuario: 'vendedor', nombre: 'Vendedor El Inge' }, 'El Inge', '2026-01-01T00:00:00Z'), {
    usuario: 'vendedor',
    nombre: 'Vendedor El Inge',
    sucursalBase: 'El Inge',
    fecha: '2026-01-01T00:00:00.000Z',
  });
});
