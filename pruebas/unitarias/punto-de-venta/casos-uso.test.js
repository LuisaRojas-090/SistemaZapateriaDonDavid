// Casos de uso de Punto de venta (agente 10): consulta por sucursal, venta de 2 modelos (escenario 12),
// partida repetida agrupada, existencia insuficiente sin cambios parciales, folios consecutivos, idempotencia
// por idOperacion, vendedor en otra sucursal, precio manipulado ignorado, último par simultáneo (escenario 13)
// y listado de ventas por sucursal visible.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  consultarProductosParaVenta,
  listarVentas,
  registrarVenta,
} from '../../../src/aplicacion/casos-uso/punto-de-venta/index.js';
import { crearContexto } from '../../../src/aplicacion/comun/contexto.js';
import { crearContenedorDePrueba } from '../autenticacion/_infra.js';

const DON_DAVID = 1;
const EL_INGE = 2;
const HER_VAZ = 3;
const CERRADA = 4; // inactiva (de _infra de Autenticación)

async function contextoDe(contenedor, usuario, sucursalTrabajoId) {
  const u = await contenedor.repos.usuarios.buscarPorUsuario(usuario);
  return crearContexto(contenedor.repos, {
    usuario: { id: u.id, usuario: u.usuario, nombre: u.nombre, rol: u.rol, sucursalId: u.sucursalId },
    sucursalTrabajoId: sucursalTrabajoId ?? u.sucursalId,
  });
}

async function preparar() {
  const base = await crearContenedorDePrueba();
  const { contenedor } = base;
  return {
    ...base,
    admin: await contextoDe(contenedor, 'admin'),
    encargado: await contextoDe(contenedor, 'encargado'), // Don David
    vendedor: await contextoDe(contenedor, 'vendedor'), // El Inge
    cliente: await contextoDe(contenedor, 'cliente1'),
  };
}

const existencia = async (contenedor, sku, suc, talla) => (await contenedor.repos.existencias.obtener(sku, suc, talla))?.pares ?? 0;
const movimientos = async (contenedor) => (await contenedor.repos.movimientos.listar({ limite: 500 })).elementos;
const vender = (contenedor, ctx, datos = {}) =>
  registrarVenta(contenedor, ctx, {
    sucursalId: EL_INGE,
    formaPago: 'Efectivo',
    partidas: [{ sku: 'DD-1110', talla: 27, pares: 1 }],
    idOperacion: randomUUID(),
    ...datos,
  });
const errorCon = (tipo, patron) => (e) => {
  assert.equal(e.tipo, tipo, `tipo esperado ${tipo}, llegó ${e.tipo}: ${e.message}`);
  if (patron) assert.match(e.message, patron);
  return true;
};

// ───────────────────────── consultarProductosParaVenta ─────────────────────────

test('consulta: vendedor ve solo su sucursal, con tallas > 0 ordenadas, y marcas de lo que hay', async () => {
  const { contenedor, vendedor } = await preparar();
  await contenedor.repos.existencias.fijar('DD-1045', EL_INGE, 26, 0); // fila en 0: no aparece
  const r = await consultarProductosParaVenta(contenedor, vendedor);
  assert.equal(r.sucursal.id, EL_INGE);
  assert.deepEqual(r.sucursales.map((s) => s.id), [EL_INGE]);
  const skus = r.productos.map((p) => p.sku);
  assert.deepEqual(skus, ['DD-1045', 'DD-1067', 'DD-1110', 'DD-1120', 'DD-1140', 'DD-1201']);
  assert.deepEqual(r.productos.find((p) => p.sku === 'DD-1045').tallas, [{ talla: 27, pares: 4 }]);
  assert.deepEqual(r.productos.find((p) => p.sku === 'DD-1110').tallas.map((t) => t.talla), [26, 27, 28, 29]);
  assert.ok(r.productos.every((p) => p.tallas.every((t) => t.pares > 0)));
  assert.deepEqual(Object.keys(r.productos[0]).sort(), ['categoria', 'fotos', 'genero', 'marca', 'nombre', 'precio', 'sku', 'tallas'].sort());
  assert.deepEqual(r.marcas, ['Cheyenne', 'Duran', 'Yukon']);
  // pedir su propia sucursal explícitamente también vale
  assert.equal((await consultarProductosParaVenta(contenedor, vendedor, String(EL_INGE))).sucursal.id, EL_INGE);
});

test('consulta: vendedor o encargado que piden otra sucursal → 403; cliente → 403', async () => {
  const { contenedor, vendedor, encargado, cliente } = await preparar();
  await assert.rejects(consultarProductosParaVenta(contenedor, vendedor, DON_DAVID), errorCon('sin_permiso'));
  await assert.rejects(consultarProductosParaVenta(contenedor, encargado, HER_VAZ), errorCon('sin_permiso'));
  await assert.rejects(consultarProductosParaVenta(contenedor, cliente), errorCon('sin_permiso'));
});

test('consulta: admin elige cualquier sucursal activa (por omisión la principal); inexistente o inactiva → 404', async () => {
  const { contenedor, admin } = await preparar();
  const porOmision = await consultarProductosParaVenta(contenedor, admin);
  assert.equal(porOmision.sucursal.id, DON_DAVID);
  assert.deepEqual(porOmision.sucursales.map((s) => s.id), [DON_DAVID, EL_INGE, HER_VAZ]); // sin la inactiva
  assert.equal((await consultarProductosParaVenta(contenedor, admin, HER_VAZ)).sucursal.nombre, 'Her-Vaz');
  await assert.rejects(consultarProductosParaVenta(contenedor, admin, 99), errorCon('no_encontrado'));
  await assert.rejects(consultarProductosParaVenta(contenedor, admin, CERRADA), errorCon('no_encontrado'));
});

// ───────────────────────── registrarVenta ─────────────────────────

test('escenario 12: venta de 2 modelos descuenta existencias, folio V-, origen Mostrador, total con precios del servidor y un movimiento por partida', async () => {
  const { contenedor, vendedor } = await preparar();
  const antes = { a: await existencia(contenedor, 'DD-1110', EL_INGE, 27), b: await existencia(contenedor, 'DD-1140', EL_INGE, 26) };
  const movAntes = (await movimientos(contenedor)).length;
  const idOperacion = randomUUID();
  const { venta, repetida } = await vender(contenedor, vendedor, {
    formaPago: 'Tarjeta de débito',
    idOperacion,
    partidas: [
      { sku: 'DD-1110', talla: 27, pares: 2 },
      { sku: 'dd-1140', talla: 26, pares: 1 },
    ],
  });
  assert.equal(repetida, false);
  assert.match(venta.folio, /^V-\d{6}$/);
  assert.equal(venta.origen, 'Mostrador');
  assert.equal(venta.apartadoFolio, null);
  assert.equal(venta.formaPago, 'Tarjeta de débito');
  assert.equal(venta.sucursalId, EL_INGE);
  assert.equal(venta.sucursal, 'El Inge');
  assert.equal(venta.registro, vendedor.usuario.nombre);
  assert.equal(venta.idOperacion, idOperacion);
  assert.equal(venta.total, 1299 * 2 + 1250);
  assert.deepEqual(
    venta.partidas.map((p) => [p.sku, p.talla, p.pares, p.precioUnitario, p.subtotal]),
    [['DD-1110', 27, 2, 1299, 2598], ['DD-1140', 26, 1, 1250, 1250]],
  );
  assert.equal(await existencia(contenedor, 'DD-1110', EL_INGE, 27), antes.a - 2);
  assert.equal(await existencia(contenedor, 'DD-1140', EL_INGE, 26), antes.b - 1);

  const mov = await movimientos(contenedor);
  assert.equal(mov.length, movAntes + 2);
  const deVenta = mov.filter((m) => m.tipo === 'Venta' && m.motivo === 'Venta en mostrador');
  assert.deepEqual(deVenta.map((m) => [m.sku, m.talla, m.pares, m.sucursalId, m.usuario, m.sucursalBase]).sort(), [
    ['DD-1110', 27, 2, EL_INGE, 'vendedor', 'El Inge'],
    ['DD-1140', 26, 1, EL_INGE, 'vendedor', 'El Inge'],
  ]);

  // Aparece en informes (12) y en el listado de ventas
  const totales = await contenedor.repos.informes.totalesVentas({ sucursalIds: [EL_INGE] });
  assert.deepEqual(totales, { vendido: 3848, tickets: 1, pares: 3 });
  const corte = await contenedor.repos.informes.corteDeCaja({ sucursalIds: [EL_INGE] });
  assert.ok(JSON.stringify(corte).includes('Tarjeta de débito'));
  assert.equal((await contenedor.repos.ventas.obtener(venta.folio)).total, 3848);
});

test('folios consecutivos y sin huecos aunque una venta falle en medio', async () => {
  const { contenedor, vendedor, encargado } = await preparar();
  const a = await vender(contenedor, vendedor);
  await assert.rejects(vender(contenedor, vendedor, { partidas: [{ sku: 'DD-1110', talla: 27, pares: 999 }] }), errorCon('conflicto'));
  const b = await vender(contenedor, encargado, { sucursalId: DON_DAVID, partidas: [{ sku: 'DD-1045', talla: 25, pares: 1 }] });
  const n = (f) => Number(f.slice(2));
  assert.equal(n(b.venta.folio), n(a.venta.folio) + 1);
});

test('partidas repetidas del mismo SKU y talla se agrupan en una sola partida', async () => {
  const { contenedor, vendedor } = await preparar();
  const antes = await existencia(contenedor, 'DD-1110', EL_INGE, 28);
  const { venta } = await vender(contenedor, vendedor, {
    partidas: [
      { sku: 'DD-1110', talla: 28, pares: 1 },
      { sku: 'dd-1110 ', talla: '28', pares: 2 },
    ],
  });
  assert.equal(venta.partidas.length, 1);
  assert.equal(venta.partidas[0].pares, 3);
  assert.equal(venta.total, 1299 * 3);
  assert.equal(await existencia(contenedor, 'DD-1110', EL_INGE, 28), antes - 3);
  const deVenta = (await movimientos(contenedor)).filter((m) => m.tipo === 'Venta');
  assert.equal(deVenta.length, 1);
});

test('agrupar puede rebasar la existencia: 2 + 2 de una talla con 3 pares → M-VE-02', async () => {
  const { contenedor, vendedor } = await preparar();
  await assert.rejects(
    vender(contenedor, vendedor, { partidas: [{ sku: 'DD-1045', talla: 26, pares: 2 }, { sku: 'DD-1045', talla: 26, pares: 2 }] }),
    errorCon('conflicto', /Mocasín Piel Clásico talla 26/),
  );
  assert.equal(await existencia(contenedor, 'DD-1045', EL_INGE, 26), 3);
});

test('existencia insuficiente: M-VE-02 con modelo y talla, campos.partidas, y NO se aplica nada (ni folio, ni venta, ni movimientos)', async () => {
  const { contenedor, vendedor } = await preparar();
  const antes = await existencia(contenedor, 'DD-1110', EL_INGE, 26);
  const movAntes = (await movimientos(contenedor)).length;
  const folioAntes = await contenedor.repos.folios.actual('V');
  const error = await vender(contenedor, vendedor, {
    partidas: [
      { sku: 'DD-1110', talla: 26, pares: 2 }, // alcanza y se descontaría primero
      { sku: 'DD-1201', talla: 25, pares: 5 }, // solo hay 4
    ],
  }).catch((e) => e);
  assert.equal(error.tipo, 'conflicto');
  assert.equal(error.estadoHttp, 409);
  const modelo = (await contenedor.repos.productos.obtener('DD-1201')).nombre;
  assert.equal(error.message, `Ya no hay existencia suficiente de ${modelo} talla 25.`);
  assert.equal(error.campos.partidas, error.message);
  assert.equal(await existencia(contenedor, 'DD-1110', EL_INGE, 26), antes);
  assert.equal(await existencia(contenedor, 'DD-1201', EL_INGE, 25), 4);
  assert.equal((await movimientos(contenedor)).length, movAntes);
  assert.equal(await contenedor.repos.folios.actual('V'), folioAntes);
  assert.equal((await contenedor.repos.ventas.listar()).length, 0);
});

test('talla sin fila de existencia en la sucursal → M-VE-02', async () => {
  const { contenedor, vendedor } = await preparar();
  await assert.rejects(vender(contenedor, vendedor, { partidas: [{ sku: 'DD-1301', talla: 24, pares: 1 }] }), errorCon('conflicto', /talla 24/));
});

test('idempotencia: el mismo idOperacion devuelve la misma venta sin descontar otra vez; un rechazo se repite igual', async () => {
  const { contenedor, vendedor } = await preparar();
  const idOperacion = randomUUID();
  const antes = await existencia(contenedor, 'DD-1110', EL_INGE, 27);
  const primera = await vender(contenedor, vendedor, { idOperacion });
  const segunda = await vender(contenedor, vendedor, { idOperacion: idOperacion.toUpperCase() });
  assert.equal(primera.repetida, false);
  assert.equal(segunda.repetida, true);
  assert.deepEqual(segunda.venta, primera.venta);
  assert.equal(await existencia(contenedor, 'DD-1110', EL_INGE, 27), antes - 1);
  assert.equal((await contenedor.repos.ventas.listar()).length, 1);
  assert.equal((await movimientos(contenedor)).filter((m) => m.tipo === 'Venta').length, 1);

  // Rechazada (M-VE-02): reenviar el mismo id da el mismo error aunque ahora sí alcance
  const idRechazo = randomUUID();
  await assert.rejects(vender(contenedor, vendedor, { idOperacion: idRechazo, partidas: [{ sku: 'DD-1201', talla: 25, pares: 9 }] }), errorCon('conflicto'));
  await contenedor.repos.existencias.fijar('DD-1201', EL_INGE, 25, 20);
  await assert.rejects(vender(contenedor, vendedor, { idOperacion: idRechazo, partidas: [{ sku: 'DD-1201', talla: 25, pares: 9 }] }), errorCon('conflicto', /talla 25/));
  assert.equal(await existencia(contenedor, 'DD-1201', EL_INGE, 25), 20);
});

test('idOperacion ausente o que no es UUID → 400 sin tocar nada', async () => {
  const { contenedor, vendedor } = await preparar();
  const antes = await existencia(contenedor, 'DD-1110', EL_INGE, 27);
  await assert.rejects(vender(contenedor, vendedor, { idOperacion: undefined }), (e) => e.tipo === 'validacion' && Boolean(e.campos.idOperacion));
  await assert.rejects(vender(contenedor, vendedor, { idOperacion: 'abc' }), (e) => e.tipo === 'validacion' && Boolean(e.campos.idOperacion));
  assert.equal(await existencia(contenedor, 'DD-1110', EL_INGE, 27), antes);
});

test('M-VE-01 sin partidas; F13: forma de pago inválida y partidas mal formadas → 400 con todos los campos', async () => {
  const { contenedor, vendedor } = await preparar();
  await assert.rejects(vender(contenedor, vendedor, { partidas: [] }), (e) => e.tipo === 'validacion' && e.campos.partidas === 'Agrega al menos un artículo al ticket.');
  await assert.rejects(vender(contenedor, vendedor, { partidas: undefined }), (e) => e.campos.partidas === 'Agrega al menos un artículo al ticket.');
  const e = await vender(contenedor, vendedor, { formaPago: 'Bitcoin', partidas: [{ sku: 'DD-1110', talla: 27, pares: 0 }] }).catch((x) => x);
  assert.equal(e.tipo, 'validacion');
  assert.ok(e.campos.formaPago);
  assert.ok(e.campos.partidas);
  // Sin forma de pago se usa Efectivo (predeterminada)
  const { venta } = await vender(contenedor, vendedor, { formaPago: undefined });
  assert.equal(venta.formaPago, 'Efectivo');
});

test('SKU inexistente → 404 sin cambios; sucursal inexistente → 404', async () => {
  const { contenedor, vendedor, admin } = await preparar();
  await assert.rejects(vender(contenedor, vendedor, { partidas: [{ sku: 'NO-EXISTE', talla: 27, pares: 1 }] }), errorCon('no_encontrado', /NO-EXISTE/));
  await assert.rejects(vender(contenedor, admin, { sucursalId: 99 }), errorCon('no_encontrado'));
  assert.equal((await contenedor.repos.ventas.listar()).length, 0);
});

test('permisos: vendedor que vende en otra sucursal → 403 sin descontar; cliente → 403; admin vende en cualquiera activa pero no en una inactiva', async () => {
  const { contenedor, vendedor, cliente, admin } = await preparar();
  const antes = await existencia(contenedor, 'DD-1045', DON_DAVID, 25);
  await assert.rejects(vender(contenedor, vendedor, { sucursalId: DON_DAVID, partidas: [{ sku: 'DD-1045', talla: 25, pares: 1 }] }), errorCon('sin_permiso'));
  assert.equal(await existencia(contenedor, 'DD-1045', DON_DAVID, 25), antes);
  await assert.rejects(vender(contenedor, cliente), errorCon('sin_permiso'));

  const { venta } = await vender(contenedor, admin, { sucursalId: HER_VAZ, partidas: [{ sku: 'DD-1045', talla: 28, pares: 1 }] });
  assert.equal(venta.sucursal, 'Her-Vaz');
  const mov = (await movimientos(contenedor)).find((m) => m.tipo === 'Venta');
  assert.equal(mov.sucursalBase, 'Todas');
  await contenedor.repos.existencias.fijar('DD-1045', CERRADA, 25, 3);
  await assert.rejects(vender(contenedor, admin, { sucursalId: CERRADA, partidas: [{ sku: 'DD-1045', talla: 25, pares: 1 }] }), errorCon('validacion'));
});

test('vendedor que cambió "Trabajando en" vende en la nueva sucursal y ya no en la asignada', async () => {
  const { contenedor } = await preparar();
  const cubriendo = await contextoDe(contenedor, 'vendedor', DON_DAVID);
  const { venta } = await vender(contenedor, cubriendo, { sucursalId: DON_DAVID, partidas: [{ sku: 'DD-1045', talla: 25, pares: 1 }] });
  assert.equal(venta.sucursalId, DON_DAVID);
  await assert.rejects(vender(contenedor, cubriendo, { sucursalId: EL_INGE }), errorCon('sin_permiso'));
});

test('precio manipulado en la petición se ignora: precioUnitario, subtotal y total salen del producto', async () => {
  const { contenedor, vendedor } = await preparar();
  const { venta } = await vender(contenedor, vendedor, {
    total: 1,
    partidas: [{ sku: 'DD-1110', talla: 27, pares: 2, precio: 1, precioUnitario: 1, subtotal: 2, nombre: 'Gratis' }],
  });
  assert.equal(venta.partidas[0].precioUnitario, 1299);
  assert.equal(venta.partidas[0].subtotal, 2598);
  assert.equal(venta.partidas[0].nombre, (await contenedor.repos.productos.obtener('DD-1110')).nombre);
  assert.equal(venta.total, 2598);
});

test('escenario 13: dos ventas simultáneas del último par → una se aplica y la otra recibe M-VE-02; nunca negativos', async () => {
  const { contenedor, vendedor } = await preparar();
  const otro = await contextoDe(contenedor, 'admin');
  await contenedor.repos.existencias.fijar('DD-1201', EL_INGE, 25, 1);
  const partidas = [{ sku: 'DD-1201', talla: 25, pares: 1 }];
  const resultados = await Promise.allSettled([
    vender(contenedor, vendedor, { partidas }),
    vender(contenedor, otro, { partidas }),
  ]);
  const ok = resultados.filter((r) => r.status === 'fulfilled');
  const fallidas = resultados.filter((r) => r.status === 'rejected');
  assert.equal(ok.length, 1);
  assert.equal(fallidas.length, 1);
  assert.equal(fallidas[0].reason.tipo, 'conflicto');
  assert.match(fallidas[0].reason.message, /^Ya no hay existencia suficiente de .+ talla 25\.$/);
  assert.equal(await existencia(contenedor, 'DD-1201', EL_INGE, 25), 0);
  assert.equal((await contenedor.repos.ventas.listar()).length, 1);
  assert.equal((await movimientos(contenedor)).filter((m) => m.tipo === 'Venta').length, 1);
});

test('20 ventas simultáneas de 1 par sobre 5 pares: 5 aplicadas con folios distintos, 15 M-VE-02, existencia 0', async () => {
  const { contenedor, vendedor } = await preparar();
  await contenedor.repos.existencias.fijar('DD-1201', EL_INGE, 25, 5);
  const resultados = await Promise.allSettled(
    Array.from({ length: 20 }, () => vender(contenedor, vendedor, { partidas: [{ sku: 'DD-1201', talla: 25, pares: 1 }] })),
  );
  const ok = resultados.filter((r) => r.status === 'fulfilled').map((r) => r.value.venta.folio);
  assert.equal(ok.length, 5);
  assert.equal(new Set(ok).size, 5);
  assert.ok(resultados.filter((r) => r.status === 'rejected').every((r) => r.reason.tipo === 'conflicto'));
  assert.equal(await existencia(contenedor, 'DD-1201', EL_INGE, 25), 0);
});

// ───────────────────────── listarVentas ─────────────────────────

test('listar ventas: admin todas (o filtra por sucursal), encargado solo la suya (otra → 403), vendedor y cliente → 403; desde/hasta', async () => {
  const { contenedor, vendedor, encargado, admin, cliente, reloj } = await preparar();
  const v1 = await vender(contenedor, vendedor);
  reloj.avanzar(60 * 60 * 1000);
  const v2 = await vender(contenedor, encargado, { sucursalId: DON_DAVID, partidas: [{ sku: 'DD-1045', talla: 25, pares: 1 }] });

  const todas = await listarVentas(contenedor, admin);
  assert.deepEqual(todas.ventas.map((v) => v.folio), [v2.venta.folio, v1.venta.folio]); // más reciente primero
  assert.equal(todas.ventas[0].sucursal, 'Don David');
  assert.equal(todas.ventas[0].registro, encargado.usuario.nombre);
  assert.deepEqual((await listarVentas(contenedor, admin, { sucursal: String(EL_INGE) })).ventas.map((v) => v.folio), [v1.venta.folio]);

  assert.deepEqual((await listarVentas(contenedor, encargado)).ventas.map((v) => v.folio), [v2.venta.folio]);
  await assert.rejects(listarVentas(contenedor, encargado, { sucursal: EL_INGE }), errorCon('sin_permiso'));
  await assert.rejects(listarVentas(contenedor, vendedor), errorCon('sin_permiso'));
  await assert.rejects(listarVentas(contenedor, cliente), errorCon('sin_permiso'));

  const corte = v2.venta.fecha;
  assert.deepEqual((await listarVentas(contenedor, admin, { desde: corte })).ventas.map((v) => v.folio), [v2.venta.folio]);
  assert.deepEqual((await listarVentas(contenedor, admin, { hasta: corte })).ventas.map((v) => v.folio), [v1.venta.folio]); // hasta exclusivo
  await assert.rejects(listarVentas(contenedor, admin, { desde: 'ayer' }), (e) => e.tipo === 'validacion' && Boolean(e.campos.desde));
});
