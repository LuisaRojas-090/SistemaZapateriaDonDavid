import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as A from '../../../src/dominio/reglas-negocio/apartados.js';
import { normalizarApartado } from '../../../src/dominio/entidades/apartado.js';
import { ErrorConflicto } from '../../../src/dominio/errores.js';

const base = (extra = {}) =>
  normalizarApartado({
    folio: 'AP-000001',
    clienteId: 10,
    sku: 'DD-1110',
    nombre: 'Bota Roper Piel Miel',
    talla: 30,
    pares: 1,
    sucursalId: 3,
    total: 1299,
    anticipoSugerido: 195,
    estado: 'Registrada',
    fechaSolicitud: '2026-01-01T00:00:00.000Z',
    fechaLimite: '2026-01-31T00:00:00.000Z',
    ...extra,
  });

test('6.1 anticipo sugerido 15 % redondeado al peso', () => {
  assert.equal(A.anticipoSugerido(1299, 1), 195);
  assert.equal(A.anticipoSugerido(899, 2), 270);
  assert.equal(A.anticipoSugerido(650, 1), 98);
  assert.equal(A.totalApartado(1299, 2), 2598);
});

test('6.1 anticipo mínimo = techo(10 %) y no mayor que el total', () => {
  assert.equal(A.anticipoMinimo(1299), 130);
  assert.equal(A.anticipoMinimo(1000), 100);
  assert.deepEqual(A.validarMontoAnticipo(129, 1299), { codigo: 'M-AP-03', datos: { min: '130' } });
  assert.equal(A.validarMontoAnticipo(130, 1299), null);
  assert.equal(A.validarMontoAnticipo(1299, 1299), null);
  assert.equal(A.validarMontoAnticipo(1300, 1299).codigo, 'M-AP-09');
  assert.equal(A.validarMontoAnticipo('abc', 1299).codigo, 'M-GEN-04');
});

test('6.2 fecha límite a 30 días; extender una sola vez hasta 60', () => {
  assert.equal(A.fechaLimite('2026-01-01T00:00:00.000Z'), '2026-01-31T00:00:00.000Z');
  const ext = A.extenderPlazo(base());
  assert.deepEqual(ext, { fechaLimite: '2026-03-02T00:00:00.000Z', extendido: true });
  assert.throws(() => A.extenderPlazo(base(ext)), (e) => e instanceof ErrorConflicto && e.codigo === 'M-AP-08');
});

test('6.3 anticipo: deja el estado en Apartado y separa los pares una vez', () => {
  const r = A.aplicarAnticipo(base({ estado: 'Confirmada' }), 195);
  assert.deepEqual(r, { cambios: { anticipoPagado: 195, estado: 'Apartado', paresSeparados: true }, separarPares: true });
  assert.equal(A.aplicarAnticipo(base({ paresSeparados: true }), 195).separarPares, false);
  assert.throws(() => A.aplicarAnticipo(base({ estado: 'Apartado' }), 195), (e) => e.codigo === 'M-AP-07' && /Apartado/.test(e.mensaje));
});

test('6.4 entrega: cobra el saldo; precio unitario = saldo / pares', () => {
  const r = A.prepararEntrega(base({ estado: 'Apartado', anticipoPagado: 195, paresSeparados: true }));
  assert.equal(r.saldo, 1104);
  assert.equal(r.descontarPares, false);
  assert.deepEqual(r.partida, { sku: 'DD-1110', nombre: 'Bota Roper Piel Miel', talla: 30, pares: 1, precioUnitario: 1104, subtotal: 1104 });
  assert.deepEqual(r.cambios, { estado: 'Recogido', paresSeparados: false });
  const dos = A.prepararEntrega(base({ pares: 2, total: 2598, anticipoPagado: 390 }));
  assert.equal(dos.partida.precioUnitario, 1104);
  assert.equal(dos.descontarPares, true, 'si no estaban separados se descuentan al entregar');
  assert.throws(() => A.prepararEntrega(base({ estado: 'Recogido' })), ErrorConflicto);
});

test('6.5 cancelación: devuelve los pares separados y no cuenta como incumplimiento', () => {
  const r = A.cerrarApartado(base({ estado: 'Apartado', paresSeparados: true }), 'Cancelado');
  assert.equal(r.devolverPares, true);
  assert.equal(r.incumplimiento, false);
  assert.equal(r.cambios.estado, 'Cancelado');
});

test('6.6 vencimiento: solo Confirmada/Apartado cuentan, una vez por folio', () => {
  const ahora = '2026-02-01T00:00:00.000Z';
  assert.ok(A.debeVencer(base(), ahora));
  assert.ok(!A.debeVencer(base(), '2026-01-15T00:00:00.000Z'));
  assert.ok(!A.debeVencer(base({ estado: 'Recogido' }), ahora));
  assert.ok(A.cuentaComoIncumplimiento(base({ estado: 'Confirmada' })));
  assert.ok(A.cuentaComoIncumplimiento(base({ estado: 'Apartado' })));
  assert.ok(!A.cuentaComoIncumplimiento(base({ estado: 'Registrada' })));
  assert.ok(!A.cuentaComoIncumplimiento(base({ estado: 'Apartado', cuentaIncumplimiento: true })));
  const r = A.cerrarApartado(base({ estado: 'Apartado', paresSeparados: true }), 'Vencido');
  assert.deepEqual(r, { cambios: { estado: 'Vencido', paresSeparados: false, cuentaIncumplimiento: true }, devolverPares: true, incumplimiento: true });
  assert.equal(A.cerrarApartado(base({ estado: 'WhatsApp abierto' }), 'Vencido').incumplimiento, false);
});

test('6.8 solicitud duplicada: mismo SKU, talla y sucursal en estado vivo', () => {
  const lista = [base({ estado: 'Cancelado', folio: 'AP-000002' }), base({ folio: 'AP-000003', estado: 'WhatsApp abierto' })];
  assert.equal(A.buscarDuplicado(lista, { sku: 'dd-1110', talla: '30', sucursalId: '3' }).folio, 'AP-000003');
  assert.equal(A.buscarDuplicado(lista, { sku: 'DD-1110', talla: 29, sucursalId: 3 }), null);
  assert.equal(A.buscarDuplicado([base({ estado: 'Recogido' })], { sku: 'DD-1110', talla: 30, sucursalId: 3 }), null);
});

test('7.1 acciones permitidas por estado y rol', () => {
  const ahora = '2026-01-10T00:00:00.000Z';
  assert.deepEqual(A.accionesPermitidas(base(), 'vendedor', ahora), ['confirmar', 'anticipo', 'entregar']);
  assert.deepEqual(A.accionesPermitidas(base(), 'encargado', ahora), ['confirmar', 'anticipo', 'entregar', 'extender', 'cancelar', 'vencerSimulado']);
  assert.deepEqual(A.accionesPermitidas(base(), 'admin', ahora, { produccion: true }), ['confirmar', 'anticipo', 'entregar', 'extender', 'cancelar']);
  assert.deepEqual(A.accionesPermitidas(base({ estado: 'Confirmada' }), 'vendedor', ahora), ['anticipo', 'entregar']);
  assert.deepEqual(A.accionesPermitidas(base({ estado: 'Apartado', extendido: true }), 'admin', ahora), ['entregar', 'cancelar', 'vencerSimulado']);
  assert.deepEqual(A.accionesPermitidas(base({ estado: 'Recogido' }), 'admin', ahora), []);
  assert.deepEqual(A.accionesPermitidas(base(), 'admin', '2026-03-01T00:00:00.000Z'), [], 'vencido por fecha');
  assert.deepEqual(A.accionesPermitidas(base(), 'cliente', ahora), []);
  assert.throws(() => A.verificarAccion(base({ estado: 'Confirmada' }), 'confirmar'), (e) => e.codigo === 'M-AP-07');
});

test('P4 mensaje y URL de WhatsApp (con WHATSAPP_GENERAL de respaldo)', () => {
  const texto = A.mensajeWhatsApp({ nombre: 'Ana López', usuario: 'ana', modelo: 'Bota Roper Piel Miel', sku: 'DD-1110', talla: 30, pares: 1, sucursal: 'Her-Vaz', folio: 'AP-000001', anticipo: 195 });
  assert.equal(texto, 'Hola, soy Ana López (ana). Quiero apartar: Bota Roper Piel Miel (DD-1110), talla 30, 1 par, sucursal Her-Vaz. Folio AP-000001. Anticipo 15%: $195.');
  assert.equal(A.urlWhatsApp('', '418 111 2222', 'Hola'), 'https://wa.me/524181112222?text=Hola');
  assert.equal(A.urlWhatsApp('4183334444', '4181112222', 'a b'), 'https://wa.me/524183334444?text=a%20b');
  assert.equal(A.urlWhatsApp('', '', 'x'), null);
  assert.equal(A.saldo(base({ anticipoPagado: 195 })), 1104);
  assert.deepEqual(A.entradaHistorial('2026-01-01T00:00:00Z', 'vendedor', 'Confirmó'), { fecha: '2026-01-01T00:00:00.000Z', usuario: 'vendedor', accion: 'Confirmó' });
});
