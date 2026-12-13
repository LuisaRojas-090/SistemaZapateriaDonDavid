// Casos de uso de Apartados (agente 07) con el reloj inyectable: plazos, extensión única, anticipo mínimo,
// separación, entrega con y sin separación, cancelación con devolución, vencimiento con y sin incumplimiento,
// bloqueo con 2, desbloqueo con base, duplicado, cliente bloqueado, idempotencia y bitácora.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  cancelarApartado,
  confirmarApartado,
  entregarApartado,
  extenderPlazo,
  listarApartados,
  listarMisApartados,
  marcarWhatsAppAbierto,
  registrarAnticipo,
  revisarVencimientos,
  simularVencimiento,
  solicitarApartado,
  consultarApartar,
} from '../../../src/aplicacion/casos-uso/apartados/index.js';
import { crearContexto } from '../../../src/aplicacion/comun/contexto.js';
import { desbloquear } from '../../../src/dominio/reglas-negocio/clientes.js';
import { crearContenedorDePrueba } from '../autenticacion/_infra.js';

const DIA = 24 * 60 * 60 * 1000;
const HER_VAZ = 3;

async function contextoDe(contenedor, usuario, sucursalTrabajoId) {
  const u = await contenedor.repos.usuarios.buscarPorUsuario(usuario);
  return crearContexto(contenedor.repos, {
    usuario: { id: u.id, usuario: u.usuario, nombre: u.nombre, rol: u.rol, sucursalId: u.sucursalId },
    sucursalTrabajoId: sucursalTrabajoId ?? u.sucursalId,
  });
}

async function crearCliente(contenedor, usuario) {
  const u = await contenedor.repos.usuarios.crear({ usuario, nombre: `Cliente ${usuario}`, rol: 'cliente', telefono: '4180000000', hashContrasena: 'x', activo: true });
  await contenedor.repos.clientes.crear({ usuarioId: u.id });
  return contextoDe(contenedor, usuario);
}

async function preparar() {
  const base = await crearContenedorDePrueba();
  const { contenedor } = base;
  return {
    ...base,
    cliente: await contextoDe(contenedor, 'cliente1'),
    admin: await contextoDe(contenedor, 'admin'),
    vendedorHV: await contextoDe(contenedor, 'vendedor', HER_VAZ),
    encargadoHV: await contextoDe(contenedor, 'encargado', HER_VAZ),
    encargadoDD: await contextoDe(contenedor, 'encargado', 1),
  };
}

const pedir = (contenedor, ctx, datos = {}) =>
  solicitarApartado(contenedor, ctx, { sku: 'DD-1110', sucursalId: HER_VAZ, talla: 30, pares: 1, ...datos });
const existencia = async (contenedor, sku = 'DD-1110', suc = HER_VAZ, talla = 30) => (await contenedor.repos.existencias.obtener(sku, suc, talla))?.pares ?? 0;
const movimientos = async (contenedor) => (await contenedor.repos.movimientos.listar({ limite: 500 })).elementos;

test('solicitar: folio AP-, total, anticipo sugerido 15 %, plazo de 30 días, estado Registrada y no separa pares', async () => {
  const { contenedor, cliente, reloj } = await preparar();
  const antes = await existencia(contenedor);
  const r = await pedir(contenedor, cliente, { pares: 2 });
  assert.equal(r.duplicado, false);
  const a = r.apartado;
  assert.match(a.folio, /^AP-\d{6}$/);
  assert.equal(a.estado, 'Registrada');
  assert.equal(a.total, 2598);
  assert.equal(a.anticipoSugerido, 390); // redondear(1299 × 2 × 15 %)
  assert.equal(a.saldo, 2598);
  assert.equal(a.sucursal, 'Her-Vaz');
  assert.deepEqual(a.cliente, { usuario: 'cliente1', nombre: 'Clienta Uno' });
  assert.deepEqual(a.acciones, []);
  assert.equal(a.color, 'gris');
  const dias = (new Date(a.fechaLimite) - new Date(a.fechaSolicitud)) / DIA;
  assert.equal(dias, 30);
  assert.ok(Math.abs(new Date(a.fechaSolicitud) - reloj.ahora()) < 5000);
  assert.equal(await existencia(contenedor), antes, 'no se descuenta todavía');
  assert.equal(a.historial.length, 1);
  const mov = (await movimientos(contenedor)).find((m) => m.motivo.includes(a.folio));
  assert.equal(mov.tipo, 'Apartado');
});

test('6.8 duplicado: la misma solicitud viva devuelve la existente con duplicado: true', async () => {
  const { contenedor, cliente } = await preparar();
  const a = await pedir(contenedor, cliente);
  const b = await pedir(contenedor, cliente, { pares: 2 });
  assert.equal(b.duplicado, true);
  assert.equal(b.apartado.folio, a.apartado.folio);
  const otra = await pedir(contenedor, cliente, { talla: 28 });
  assert.equal(otra.duplicado, false);
  assert.notEqual(otra.apartado.folio, a.apartado.folio);
});

test('F4: sucursal sin el modelo, talla sin existencia, más pares que la existencia, modelo inexistente o agotado', async () => {
  const { contenedor, cliente } = await preparar();
  await assert.rejects(pedir(contenedor, cliente, { pares: 4 }), (e) => e.tipo === 'validacion' && /Her-Vaz/.test(e.campos.pares));
  await assert.rejects(pedir(contenedor, cliente, { talla: 25 }), (e) => e.tipo === 'validacion' && Boolean(e.campos.talla));
  await assert.rejects(pedir(contenedor, cliente, { pares: 6 }), (e) => e.tipo === 'validacion' && Boolean(e.campos.pares));
  await assert.rejects(pedir(contenedor, cliente, { sucursalId: 4 }), (e) => e.tipo === 'validacion' && Boolean(e.campos.sucursalId));
  await assert.rejects(pedir(contenedor, cliente, { sku: 'NO-EXISTE' }), (e) => e.tipo === 'no_encontrado' && e.mensaje === 'Elige primero un modelo.');
  await assert.rejects(pedir(contenedor, cliente, { sku: 'DD-1130' }), (e) => e.tipo === 'conflicto' && /no tiene existencia/.test(e.mensaje));
});

test('solo clientes: el personal recibe 403 M-PERM-01', async () => {
  const { contenedor, vendedorHV } = await preparar();
  await assert.rejects(pedir(contenedor, vendedorHV), (e) => e.tipo === 'sin_permiso');
});

test('WhatsApp: solo el dueño; Registrada → WhatsApp abierto; URL con el mensaje de P4 y WHATSAPP_GENERAL', async () => {
  const { contenedor, cliente } = await preparar();
  const otro = await crearCliente(contenedor, 'otra.persona');
  const { apartado } = await pedir(contenedor, cliente);
  await assert.rejects(marcarWhatsAppAbierto(contenedor, otro, { folio: apartado.folio }), (e) => e.tipo === 'sin_permiso');
  await assert.rejects(marcarWhatsAppAbierto(contenedor, cliente, { folio: 'AP-999999' }), (e) => e.tipo === 'no_encontrado');
  const sinNumero = await marcarWhatsAppAbierto(contenedor, cliente, { folio: apartado.folio });
  assert.equal(sinNumero.urlWhatsApp, null);
  assert.equal(sinNumero.apartado.estado, 'WhatsApp abierto');
  const r = await marcarWhatsAppAbierto(contenedor, cliente, { folio: apartado.folio }, { whatsappGeneral: '418 111 2233' });
  assert.equal(r.apartado.estado, 'WhatsApp abierto');
  assert.ok(r.urlWhatsApp.startsWith('https://wa.me/524181112233?text='));
  const texto = decodeURIComponent(r.urlWhatsApp.split('text=')[1]);
  assert.equal(
    texto,
    `Hola, soy Clienta Uno (cliente1). Quiero apartar: Bota Roper Piel Miel (DD-1110), talla 30, 1 par, sucursal Her-Vaz. Folio ${apartado.folio}. Anticipo 15%: $195.`,
  );
  await contenedor.repos.sucursales.actualizar(HER_VAZ, { whatsapp: '4189998877' });
  const conSucursal = await marcarWhatsAppAbierto(contenedor, cliente, { folio: apartado.folio }, { whatsappGeneral: '4181112233' });
  assert.ok(conSucursal.urlWhatsApp.startsWith('https://wa.me/524189998877?text='));
});

test('escenario 7: confirmar, anticipo menor al 10 % rechazado, luego el sugerido separa pares con Salida', async () => {
  const { contenedor, cliente, vendedorHV } = await preparar();
  const { apartado } = await pedir(contenedor, cliente);
  const c = await confirmarApartado(contenedor, vendedorHV, { folio: apartado.folio });
  assert.equal(c.apartado.estado, 'Confirmada');
  assert.deepEqual(c.apartado.acciones, ['anticipo', 'entregar']);
  await assert.rejects(confirmarApartado(contenedor, vendedorHV, { folio: apartado.folio }), (e) => e.tipo === 'conflicto' && /estado: Confirmada/.test(e.mensaje));

  const antes = await existencia(contenedor);
  await assert.rejects(
    registrarAnticipo(contenedor, vendedorHV, { folio: apartado.folio, monto: 100, formaPago: 'Efectivo', idOperacion: randomUUID() }),
    (e) => e.tipo === 'validacion' && e.campos.monto === 'El anticipo mínimo es $130 (10% del total).',
  );
  await assert.rejects(
    registrarAnticipo(contenedor, vendedorHV, { folio: apartado.folio, monto: 5000, formaPago: 'Efectivo' }),
    (e) => e.tipo === 'validacion' && /mayor que el total/.test(e.campos.monto),
  );
  const r = await registrarAnticipo(contenedor, vendedorHV, { folio: apartado.folio, monto: 195, formaPago: 'Tarjeta de débito', idOperacion: randomUUID() });
  assert.equal(r.apartado.estado, 'Apartado');
  assert.equal(r.apartado.anticipoPagado, 195);
  assert.equal(r.apartado.paresSeparados, true);
  assert.equal(r.apartado.saldo, 1104);
  assert.equal(r.anticipo.monto, 195);
  assert.equal(r.anticipo.formaPago, 'Tarjeta de débito');
  assert.equal(await existencia(contenedor), antes - 1);
  const movs = await movimientos(contenedor);
  assert.ok(movs.some((m) => m.tipo === 'Salida' && m.motivo === `Apartado ${apartado.folio}` && m.usuario === 'vendedor'));
  assert.ok(movs.some((m) => m.tipo === 'Apartado' && m.motivo === `Recibió anticipo de $195 del apartado ${apartado.folio} (cliente cliente1)`));
  assert.ok(movs.some((m) => m.motivo === `Confirmó el apartado ${apartado.folio} (cliente cliente1)`));
  assert.equal((await contenedor.repos.anticipos.listar({ apartadoFolio: apartado.folio })).length, 1);
});

test('anticipo: idempotente por idOperacion (no separa dos veces) y M-AP-04 si no alcanza', async () => {
  const { contenedor, cliente, vendedorHV } = await preparar();
  const { apartado } = await pedir(contenedor, cliente, { pares: 3 });
  const id = randomUUID();
  const antes = await existencia(contenedor);
  const a = await registrarAnticipo(contenedor, vendedorHV, { folio: apartado.folio, monto: 600, formaPago: 'Efectivo', idOperacion: id });
  const b = await registrarAnticipo(contenedor, vendedorHV, { folio: apartado.folio, monto: 600, formaPago: 'Efectivo', idOperacion: id });
  assert.equal(b.apartado.folio, a.apartado.folio);
  assert.equal(b.anticipo.id, a.anticipo.id);
  assert.equal(await existencia(contenedor), antes - 3);
  assert.equal((await contenedor.repos.anticipos.listar({ apartadoFolio: apartado.folio })).length, 1);

  // Otro apartado pide los mismos pares: ya no alcanzan al separar.
  const otro = await crearCliente(contenedor, 'otro.cliente');
  await contenedor.repos.existencias.fijar('DD-1110', HER_VAZ, 30, 1);
  const { apartado: segundo } = await pedir(contenedor, otro, { pares: 1 });
  await contenedor.repos.existencias.fijar('DD-1110', HER_VAZ, 30, 0);
  const idFallido = randomUUID();
  await assert.rejects(
    registrarAnticipo(contenedor, vendedorHV, { folio: segundo.folio, monto: 195, formaPago: 'Efectivo', idOperacion: idFallido }),
    (e) => e.tipo === 'conflicto' && e.mensaje === 'No hay existencia suficiente de esa talla en Her-Vaz.',
  );
  // Reenviar el mismo id devuelve el mismo error sin aplicar nada.
  await assert.rejects(
    registrarAnticipo(contenedor, vendedorHV, { folio: segundo.folio, monto: 195, formaPago: 'Efectivo', idOperacion: idFallido }),
    (e) => e.tipo === 'conflicto' && /Her-Vaz/.test(e.mensaje),
  );
  assert.equal(await existencia(contenedor), 0, 'nunca negativos');
  assert.equal((await contenedor.repos.apartados.obtener(segundo.folio)).estado, 'Registrada');
});

test('escenario 8: entregar cobra solo el saldo (venta origen Apartado) y no descuenta otra vez si estaba separado', async () => {
  const { contenedor, cliente, vendedorHV } = await preparar();
  const { apartado } = await pedir(contenedor, cliente);
  await registrarAnticipo(contenedor, vendedorHV, { folio: apartado.folio, monto: 195, formaPago: 'Efectivo', idOperacion: randomUUID() });
  const separado = await existencia(contenedor);
  const r = await entregarApartado(contenedor, vendedorHV, { folio: apartado.folio, formaPago: 'Transferencia', idOperacion: randomUUID() });
  assert.equal(r.apartado.estado, 'Recogido');
  assert.equal(r.apartado.color, 'verde-oscuro');
  assert.equal(r.apartado.ventaFolio, r.venta.folio);
  assert.equal(r.venta.origen, 'Apartado');
  assert.equal(r.venta.apartadoFolio, apartado.folio);
  assert.equal(r.venta.total, 1104);
  assert.equal(r.venta.formaPago, 'Transferencia');
  assert.deepEqual(r.venta.partidas.map((p) => [p.sku, p.talla, p.pares, p.precioUnitario, p.subtotal]), [['DD-1110', 30, 1, 1104, 1104]]);
  assert.equal(await existencia(contenedor), separado);
  const movs = await movimientos(contenedor);
  assert.ok(movs.some((m) => m.tipo === 'Venta' && m.motivo === `Apartado recogido ${apartado.folio}`));
  assert.ok(movs.some((m) => m.motivo === `Entregó al cliente el apartado ${apartado.folio} (cliente cliente1)`));
  await assert.rejects(entregarApartado(contenedor, vendedorHV, { folio: apartado.folio, formaPago: 'Efectivo' }), (e) => e.tipo === 'conflicto');
});

test('entregar sin separar descuenta en ese momento; si no alcanza M-AP-05', async () => {
  const { contenedor, cliente, vendedorHV } = await preparar();
  const { apartado } = await pedir(contenedor, cliente, { pares: 2 });
  const antes = await existencia(contenedor);
  const r = await entregarApartado(contenedor, vendedorHV, { folio: apartado.folio, formaPago: 'Efectivo' });
  assert.equal(r.venta.total, 2598);
  assert.equal(r.venta.partidas[0].precioUnitario, 1299);
  assert.equal(await existencia(contenedor), antes - 2);

  const { apartado: otro } = await pedir(contenedor, cliente, { pares: 1 });
  await contenedor.repos.existencias.fijar('DD-1110', HER_VAZ, 30, 0);
  await assert.rejects(entregarApartado(contenedor, vendedorHV, { folio: otro.folio, formaPago: 'Efectivo' }), (e) => e.tipo === 'conflicto' && e.mensaje === 'No hay existencia suficiente para entregar.');
  await assert.rejects(entregarApartado(contenedor, vendedorHV, { folio: otro.folio, formaPago: 'Cheque' }), (e) => e.tipo === 'validacion' && Boolean(e.campos.formaPago));
});

test('extender: +30 días una sola vez (M-AP-08), solo admin y encargado', async () => {
  const { contenedor, cliente, vendedorHV, encargadoHV } = await preparar();
  const { apartado } = await pedir(contenedor, cliente);
  await assert.rejects(extenderPlazo(contenedor, vendedorHV, { folio: apartado.folio }), (e) => e.tipo === 'sin_permiso');
  const r = await extenderPlazo(contenedor, encargadoHV, { folio: apartado.folio });
  assert.equal(r.apartado.extendido, true);
  assert.equal((new Date(r.apartado.fechaLimite) - new Date(apartado.fechaSolicitud)) / DIA, 60);
  assert.ok(!r.apartado.acciones.includes('extender'));
  await assert.rejects(extenderPlazo(contenedor, encargadoHV, { folio: apartado.folio }), (e) => e.tipo === 'conflicto' && e.mensaje === 'El plazo ya se extendió una vez.');
  assert.ok((await movimientos(contenedor)).some((m) => m.motivo === `Extendió el plazo del apartado ${apartado.folio} (cliente cliente1)`));
});

test('cancelar: los pares separados regresan (Entrada) y no cuenta como incumplimiento; vendedor no puede', async () => {
  const { contenedor, cliente, vendedorHV, encargadoHV } = await preparar();
  const { apartado } = await pedir(contenedor, cliente);
  const antes = await existencia(contenedor);
  await registrarAnticipo(contenedor, vendedorHV, { folio: apartado.folio, monto: 195, formaPago: 'Efectivo' });
  await assert.rejects(cancelarApartado(contenedor, vendedorHV, { folio: apartado.folio }), (e) => e.tipo === 'sin_permiso');
  const r = await cancelarApartado(contenedor, encargadoHV, { folio: apartado.folio, idOperacion: randomUUID() });
  assert.equal(r.apartado.estado, 'Cancelado');
  assert.equal(r.apartado.paresSeparados, false);
  assert.deepEqual(r.apartado.acciones, []);
  assert.equal(await existencia(contenedor), antes);
  const movs = await movimientos(contenedor);
  assert.ok(movs.some((m) => m.tipo === 'Entrada' && m.motivo === `Apartado cancelado ${apartado.folio}`));
  assert.ok(movs.some((m) => m.motivo === `Canceló el apartado ${apartado.folio} (cliente cliente1)`));
  const c = await contenedor.repos.clientes.obtener(cliente.usuario.id);
  assert.deepEqual(c.incumplimientos, []);
  await assert.rejects(cancelarApartado(contenedor, encargadoHV, { folio: apartado.folio }), (e) => e.tipo === 'conflicto' && /estado: Cancelado/.test(e.mensaje));
});

test('6.6 vencimiento con el reloj: Registrada vence sin incumplimiento; Apartado vence, devuelve pares y cuenta una vez', async () => {
  const { contenedor, cliente, vendedorHV, reloj } = await preparar();
  const { apartado: registrada } = await pedir(contenedor, cliente, { talla: 28 });
  const { apartado: conAnticipo } = await pedir(contenedor, cliente, { talla: 30 });
  await registrarAnticipo(contenedor, vendedorHV, { folio: conAnticipo.folio, monto: 195, formaPago: 'Efectivo' });
  const separado = await existencia(contenedor);

  reloj.avanzar(29 * DIA);
  assert.deepEqual((await revisarVencimientos(contenedor)).vencidos, []);
  reloj.avanzar(2 * DIA);
  const r = await revisarVencimientos(contenedor);
  assert.deepEqual(r.vencidos.sort(), [registrada.folio, conAnticipo.folio].sort());
  assert.deepEqual(r.incumplimientos, [conAnticipo.folio]);
  assert.equal(await existencia(contenedor), separado + 1, 'regresan al inventario');
  assert.equal((await contenedor.repos.apartados.obtener(conAnticipo.folio)).cuentaIncumplimiento, true);
  assert.equal((await contenedor.repos.apartados.obtener(registrada.folio)).cuentaIncumplimiento, false);
  const c = await contenedor.repos.clientes.obtener(cliente.usuario.id);
  assert.deepEqual(c.incumplimientos, [conAnticipo.folio]);
  assert.equal(c.bloqueado, false);
  assert.ok((await movimientos(contenedor)).some((m) => m.tipo === 'Entrada' && m.motivo === `Apartado vencido ${conAnticipo.folio}` && m.usuario === 'sistema'));

  // Idempotente: otra revisión no cambia nada.
  assert.deepEqual((await revisarVencimientos(contenedor)).vencidos, []);
  assert.equal(await existencia(contenedor), separado + 1);
});

test('extender evita el vencimiento a los 31 días; vence a los 61', async () => {
  const { contenedor, cliente, encargadoHV, reloj } = await preparar();
  const { apartado } = await pedir(contenedor, cliente);
  await extenderPlazo(contenedor, encargadoHV, { folio: apartado.folio });
  reloj.avanzar(31 * DIA);
  await revisarVencimientos(contenedor);
  assert.equal((await contenedor.repos.apartados.obtener(apartado.folio)).estado, 'Registrada');
  reloj.avanzar(30 * DIA);
  await revisarVencimientos(contenedor);
  assert.equal((await contenedor.repos.apartados.obtener(apartado.folio)).estado, 'Vencido');
});

test('escenario 9: vencer (simulación) dos confirmados bloquea; no puede apartar; desbloqueado puede de nuevo', async () => {
  const { contenedor, cliente, encargadoHV, vendedorHV } = await preparar();
  const { apartado: a } = await pedir(contenedor, cliente, { talla: 28 });
  const { apartado: b } = await pedir(contenedor, cliente, { talla: 30 });
  await confirmarApartado(contenedor, vendedorHV, { folio: a.folio });
  await confirmarApartado(contenedor, vendedorHV, { folio: b.folio });
  await assert.rejects(simularVencimiento(contenedor, vendedorHV, { folio: a.folio }), (e) => e.tipo === 'sin_permiso');
  await assert.rejects(simularVencimiento(contenedor, encargadoHV, { folio: a.folio }, { produccion: true }), (e) => e.tipo === 'no_encontrado');

  const r1 = await simularVencimiento(contenedor, encargadoHV, { folio: a.folio });
  assert.equal(r1.apartado.estado, 'Vencido');
  assert.equal(r1.cliente.bloqueado, false);
  assert.equal(r1.cliente.incumplimientosActivos, 1);
  const r2 = await simularVencimiento(contenedor, encargadoHV, { folio: b.folio });
  assert.equal(r2.cliente.bloqueado, true);
  assert.equal(r2.cliente.motivoBloqueo, `2 apartados vencidos sin recoger (${a.folio}, ${b.folio})`);
  assert.deepEqual(r2.cliente.historial, [b.folio, a.folio]);
  await assert.rejects(simularVencimiento(contenedor, encargadoHV, { folio: b.folio }), (e) => e.tipo === 'conflicto');

  await assert.rejects(pedir(contenedor, cliente, { talla: 28 }), (e) => e.tipo === 'sin_permiso' && e.mensaje === 'Tu cuenta está bloqueada para apartar.');
  const mis = await listarMisApartados(contenedor, cliente);
  assert.equal(mis.cliente.bloqueado, true);

  // 6.7 desbloqueo (lo hace 09 con el dominio): la base deja de contar los anteriores.
  const c = await contenedor.repos.clientes.obtener(cliente.usuario.id);
  await contenedor.repos.clientes.actualizar(cliente.usuario.id, desbloquear(c));
  const nuevo = await pedir(contenedor, cliente, { talla: 28 });
  assert.equal(nuevo.duplicado, false);
  assert.equal(nuevo.apartado.estado, 'Registrada');
});

test('listar del panel: solo sucursales visibles, filtros por estado y búsqueda; Mis apartados del más reciente', async () => {
  const { contenedor, cliente, admin, vendedorHV, encargadoDD, reloj } = await preparar();
  const { apartado: a } = await pedir(contenedor, cliente);
  reloj.avanzar(1000);
  const { apartado: b } = await pedir(contenedor, cliente, { sucursalId: 1, sku: 'DD-1045', talla: 26 });
  const mis = await listarMisApartados(contenedor, cliente);
  assert.deepEqual(mis.apartados.map((x) => x.folio), [b.folio, a.folio]);

  assert.deepEqual((await listarApartados(contenedor, admin)).apartados.map((x) => x.folio), [b.folio, a.folio]);
  assert.deepEqual((await listarApartados(contenedor, vendedorHV)).apartados.map((x) => x.folio), [a.folio]);
  assert.deepEqual((await listarApartados(contenedor, encargadoDD)).apartados.map((x) => x.folio), [b.folio]);
  assert.deepEqual((await listarApartados(contenedor, admin, { buscar: a.folio.toLowerCase() })).apartados.map((x) => x.folio), [a.folio]);
  assert.equal((await listarApartados(contenedor, admin, { buscar: 'cliente1' })).apartados.length, 2);
  assert.equal((await listarApartados(contenedor, admin, { estado: 'Confirmada' })).apartados.length, 0);
  assert.equal((await listarApartados(contenedor, admin, { estado: 'nada' })).filtros.estado, 'vivos');

  // personal solo opera su sucursal visible
  await assert.rejects(confirmarApartado(contenedor, encargadoDD, { folio: a.folio }), (e) => e.tipo === 'sin_permiso');
  await assert.rejects(listarApartados(contenedor, cliente), (e) => e.tipo === 'sin_permiso');
  await assert.rejects(listarMisApartados(contenedor, admin), (e) => e.tipo === 'sin_permiso');

  // acciones por rol (tabla 7.1)
  const vistaAdmin = (await listarApartados(contenedor, admin)).apartados.find((x) => x.folio === a.folio);
  assert.deepEqual(vistaAdmin.acciones, ['confirmar', 'anticipo', 'entregar', 'extender', 'cancelar', 'vencerSimulado']);
  const vistaProd = (await listarApartados(contenedor, admin, {}, { produccion: true })).apartados.find((x) => x.folio === a.folio);
  assert.ok(!vistaProd.acciones.includes('vencerSimulado'));
  const vistaVendedor = (await listarApartados(contenedor, vendedorHV)).apartados[0];
  assert.deepEqual(vistaVendedor.acciones, ['confirmar', 'anticipo', 'entregar']);
});

test('consultarApartar: modelo con sus sucursales activas con existencia y estado del cliente', async () => {
  const { contenedor, cliente } = await preparar();
  const r = await consultarApartar(contenedor, cliente, { sku: 'dd-1110' });
  assert.equal(r.producto.sku, 'DD-1110');
  assert.deepEqual(r.sucursales.map((s) => s.nombre), ['Don David', 'El Inge', 'Her-Vaz']);
  assert.equal(r.anticipoSugerido, 195);
  assert.deepEqual(r.cliente, { bloqueado: false, motivoBloqueo: '' });
  const nada = await consultarApartar(contenedor, {}, { sku: 'NO-EXISTE' });
  assert.equal(nada.producto, null);
  assert.equal(nada.cliente, null);
});

test('todo cambio de estado deja historial en el apartado', async () => {
  const { contenedor, cliente, vendedorHV } = await preparar();
  const { apartado } = await pedir(contenedor, cliente);
  await marcarWhatsAppAbierto(contenedor, cliente, { folio: apartado.folio });
  await confirmarApartado(contenedor, vendedorHV, { folio: apartado.folio });
  await registrarAnticipo(contenedor, vendedorHV, { folio: apartado.folio, monto: 195, formaPago: 'Efectivo' });
  await entregarApartado(contenedor, vendedorHV, { folio: apartado.folio, formaPago: 'Efectivo' });
  const final = await contenedor.repos.apartados.obtener(apartado.folio);
  assert.deepEqual(
    final.historial.map((h) => h.usuario),
    ['cliente1', 'cliente1', 'vendedor', 'vendedor', 'vendedor'],
  );
  const conFolio = (await movimientos(contenedor)).filter((m) => m.motivo.includes(apartado.folio));
  assert.equal(conFolio.length, 7); // solicitud, WhatsApp, confirmación, Salida + anticipo, Venta + entrega
});
