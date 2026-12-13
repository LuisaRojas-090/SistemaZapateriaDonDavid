// Casos de uso de Traspasos (agente 11): envío y existencia del origen, recepción que suma (incluida una talla
// nueva en el destino), cancelación que regresa, permisos de recepción y cancelación por sucursal de trabajo,
// doble recepción rechazada, destino inactivo rechazado, invariante de pares y escenario 14.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  cancelarTraspaso,
  enviarTraspaso,
  listarTraspasos,
  prepararEnvio,
  recibirTraspaso,
} from '../../../src/aplicacion/casos-uso/traspasos/index.js';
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
    vendedorEnHerVaz: await contextoDe(contenedor, 'vendedor', HER_VAZ), // "Trabajando en" Her-Vaz (D-07)
    cliente: await contextoDe(contenedor, 'cliente1'),
  };
}

const existencia = async (contenedor, sku, suc, talla) => (await contenedor.repos.existencias.obtener(sku, suc, talla))?.pares ?? 0;
const movimientos = async (contenedor) => (await contenedor.repos.movimientos.listar({ limite: 500 })).elementos;
const errorCon = (tipo, patron) => (e) => {
  assert.equal(e.tipo, tipo, `tipo esperado ${tipo}, llegó ${e.tipo}: ${e.message}`);
  if (patron) assert.match(e.message, patron);
  return true;
};
const camposCon = (campos) => (e) => {
  assert.equal(e.tipo, 'validacion', e.message);
  for (const [campo, patron] of Object.entries(campos)) assert.match(e.campos[campo] ?? '', patron, `campo ${campo}: ${JSON.stringify(e.campos)}`);
  return true;
};

/** Pares de un modelo en todas las sucursales + los que van en tránsito. */
async function paresTotales(contenedor, sku) {
  const filas = await contenedor.repos.existencias.listar({ sku });
  const enTransito = (await contenedor.repos.traspasos.listar({ estado: 'En tránsito' })).filter((t) => t.sku === sku);
  return filas.reduce((s, f) => s + f.pares, 0) + enTransito.reduce((s, t) => s + t.pares, 0);
}

// ───────────────────────── enviarTraspaso ─────────────────────────

test('envío: descuenta del origen, crea T-000001 en tránsito con quién envía y registra el movimiento', async () => {
  const { contenedor, encargado } = await preparar();
  const antes = await existencia(contenedor, 'DD-1110', DON_DAVID, 27); // 5
  const { traspaso } = await enviarTraspaso(contenedor, encargado, { destino: HER_VAZ, sku: 'dd-1110', talla: '27', pares: '2', nota: '  lo lleva Pedro  ' });

  assert.equal(await existencia(contenedor, 'DD-1110', DON_DAVID, 27), antes - 2);
  assert.equal(await existencia(contenedor, 'DD-1110', HER_VAZ, 27), 0, 'no suma al destino hasta recibir');
  assert.equal(traspaso.folio, 'T-000001');
  assert.equal(traspaso.estado, 'En tránsito');
  assert.equal(traspaso.color, 'ambar');
  assert.equal(traspaso.origen, 'Don David');
  assert.equal(traspaso.destino, 'Her-Vaz');
  assert.equal(traspaso.sku, 'DD-1110');
  assert.equal(traspaso.nombre, 'Bota Roper Piel Miel');
  assert.equal(traspaso.talla, 27);
  assert.equal(traspaso.pares, 2);
  assert.equal(traspaso.nota, 'lo lleva Pedro');
  assert.equal(traspaso.para, null);
  assert.equal(traspaso.envio.usuario, 'encargado');
  assert.equal(traspaso.envio.nombre, 'Encargado Don David');
  assert.equal(traspaso.envio.sucursalBase, 'Don David');
  assert.ok(traspaso.envio.fecha);
  assert.equal(traspaso.recepcion, null);
  assert.equal(traspaso.puedeRecibir, false, 'el encargado de Don David no es el destino');
  assert.equal(traspaso.puedeCancelar, true, 'sí es el origen');

  const [m] = await movimientos(contenedor);
  assert.equal(m.tipo, 'Traspaso');
  assert.equal(m.motivo, 'Envío T-000001: sale de Don David hacia Her-Vaz');
  assert.equal(m.sucursalId, DON_DAVID);
  assert.equal(m.destinoId, HER_VAZ);
  assert.equal(m.usuario, 'encargado');
  assert.equal(m.rol, 'encargado');
  assert.equal(m.sucursalBase, 'Don David');
  assert.equal(m.sku, 'DD-1110');
  assert.equal(m.talla, 27);
  assert.equal(m.pares, 2);
});

test('envío: "Para" acepta solo empleados activos del destino y queda en el traspaso y en "recibe"', async () => {
  const { contenedor, admin } = await preparar();
  const vendedorInge = await contenedor.repos.usuarios.buscarPorUsuario('vendedor');
  const { traspaso } = await enviarTraspaso(contenedor, admin, { origen: DON_DAVID, destino: EL_INGE, sku: 'DD-1045', talla: 25, pares: 1, paraUsuario: String(vendedorInge.id) });
  assert.equal(traspaso.para, 'Vendedor El Inge');
  assert.equal(traspaso.paraUsuarioId, vendedorInge.id);
  assert.equal(traspaso.envio.sucursalBase, 'Todas');
  assert.equal((await movimientos(contenedor))[0].recibe, 'Vendedor El Inge');

  const encargado = await contenedor.repos.usuarios.buscarPorUsuario('encargado'); // es de Don David, no de Her-Vaz
  await assert.rejects(
    enviarTraspaso(contenedor, admin, { origen: DON_DAVID, destino: HER_VAZ, sku: 'DD-1045', talla: 25, pares: 1, paraUsuario: encargado.id }),
    camposCon({ paraUsuario: /opción válida/ }),
  );
});

test('envío: F9 devuelve todos los errores a la vez (M-TR-01, M-TR-03, M-TR-04) y no cambia nada', async () => {
  const { contenedor, encargado } = await preparar();
  await assert.rejects(enviarTraspaso(contenedor, encargado, { destino: '', sku: '', talla: '', pares: 0 }), (e) => {
    assert.equal(e.tipo, 'validacion');
    assert.equal(e.campos.destino, 'Elige la sucursal destino.');
    assert.equal(e.campos.sku, 'Elige modelo y talla con existencia.');
    assert.equal(e.campos.pares, 'La cantidad debe ser al menos 1.');
    return true;
  });
  assert.equal((await contenedor.repos.traspasos.listar()).length, 0);
  assert.equal((await movimientos(contenedor)).length, 0);
});

test('envío: destino igual al origen (M-TR-02), destino inactivo (M-TR-01) y más pares que la existencia (M-TR-05)', async () => {
  const { contenedor, admin, encargado } = await preparar();
  await assert.rejects(enviarTraspaso(contenedor, encargado, { destino: DON_DAVID, sku: 'DD-1110', talla: 27, pares: 1 }), camposCon({ destino: /distinto al origen/ }));
  await assert.rejects(enviarTraspaso(contenedor, admin, { origen: DON_DAVID, destino: CERRADA, sku: 'DD-1110', talla: 27, pares: 1 }), camposCon({ destino: /Elige la sucursal destino/ }));
  await assert.rejects(
    enviarTraspaso(contenedor, encargado, { destino: HER_VAZ, sku: 'DD-1110', talla: 27, pares: 6 }),
    camposCon({ pares: /^Solo hay 5 par\(es\) de esa talla en Don David\.$/ }),
  );
  // talla sin fila en el origen y SKU sin existencia → M-TR-03
  await assert.rejects(enviarTraspaso(contenedor, encargado, { destino: HER_VAZ, sku: 'DD-1110', talla: 30, pares: 1 }), camposCon({ sku: /modelo y talla/ }));
  await assert.rejects(enviarTraspaso(contenedor, encargado, { destino: HER_VAZ, sku: 'DD-1130', talla: 27, pares: 1 }), camposCon({ sku: /modelo y talla/ }));
  // SKU inexistente → 404
  await assert.rejects(enviarTraspaso(contenedor, encargado, { destino: HER_VAZ, sku: 'NO-EXISTE', talla: 27, pares: 1 }), errorCon('no_encontrado', /Modelo no encontrado/));
  assert.equal(await existencia(contenedor, 'DD-1110', DON_DAVID, 27), 5);
  assert.equal((await contenedor.repos.traspasos.listar()).length, 0);
});

test('envío: el origen de encargado y vendedor es su sucursal de trabajo; pedir otro → 403; cliente → 403', async () => {
  const { contenedor, vendedor, encargado, cliente, vendedorEnHerVaz } = await preparar();
  await assert.rejects(enviarTraspaso(contenedor, vendedor, { origen: DON_DAVID, destino: HER_VAZ, sku: 'DD-1110', talla: 27, pares: 1 }), errorCon('sin_permiso'));
  await assert.rejects(enviarTraspaso(contenedor, cliente, { destino: HER_VAZ, sku: 'DD-1110', talla: 27, pares: 1 }), errorCon('sin_permiso'));
  // pedir explícitamente su propia sucursal vale
  const { traspaso } = await enviarTraspaso(contenedor, encargado, { origen: String(DON_DAVID), destino: HER_VAZ, sku: 'DD-1110', talla: 27, pares: 1 });
  assert.equal(traspaso.origen, 'Don David');
  // el vendedor "trabajando en" Her-Vaz envía desde Her-Vaz
  const r = await enviarTraspaso(contenedor, vendedorEnHerVaz, { destino: EL_INGE, sku: 'DD-1110', talla: 30, pares: 1 });
  assert.equal(r.traspaso.origen, 'Her-Vaz');
  assert.equal(r.traspaso.envio.sucursalBase, 'El Inge', 'la sucursal base es la asignada, no la de trabajo');
});

test('envío: dos envíos simultáneos por los últimos pares → uno pasa y el otro recibe 409/400 sin negativos', async () => {
  const { contenedor, encargado } = await preparar();
  const datos = { destino: HER_VAZ, sku: 'DD-1201', talla: 24, pares: 2 }; // Don David tiene 2
  const resultados = await Promise.allSettled([enviarTraspaso(contenedor, encargado, datos), enviarTraspaso(contenedor, encargado, datos)]);
  assert.equal(resultados.filter((r) => r.status === 'fulfilled').length, 1);
  const rechazo = resultados.find((r) => r.status === 'rejected').reason;
  assert.ok(['conflicto', 'validacion'].includes(rechazo.tipo));
  assert.match(rechazo.campos.pares ?? rechazo.campos.sku ?? '', /Solo hay 0|modelo y talla/);
  assert.equal(await existencia(contenedor, 'DD-1201', DON_DAVID, 24), 0);
  assert.equal((await contenedor.repos.traspasos.listar()).length, 1);
});

// ───────────────────────── recibir / cancelar ─────────────────────────

test('recepción: suma al destino (crea la talla nueva), guarda quién recibió y registra el movimiento', async () => {
  const { contenedor, encargado, vendedorEnHerVaz } = await preparar();
  assert.equal(await contenedor.repos.existencias.obtener('DD-1110', HER_VAZ, 27), null, 'Her-Vaz no tiene talla 27');
  const { traspaso: enviado } = await enviarTraspaso(contenedor, encargado, { destino: HER_VAZ, sku: 'DD-1110', talla: 27, pares: 3 });

  const { traspaso } = await recibirTraspaso(contenedor, vendedorEnHerVaz, enviado.folio.toLowerCase());
  assert.equal(traspaso.estado, 'Recibido');
  assert.equal(traspaso.color, 'verde');
  assert.equal(traspaso.recepcion.usuario, 'vendedor');
  assert.equal(traspaso.recepcion.nombre, 'Vendedor El Inge');
  assert.equal(traspaso.recepcion.sucursalBase, 'El Inge');
  assert.ok(traspaso.recepcion.fecha);
  assert.equal(traspaso.puedeRecibir, false);
  assert.equal(traspaso.puedeCancelar, false);
  assert.equal(await existencia(contenedor, 'DD-1110', HER_VAZ, 27), 3);
  assert.equal(await existencia(contenedor, 'DD-1110', DON_DAVID, 27), 2);

  const [m] = await movimientos(contenedor);
  assert.equal(m.tipo, 'Traspaso');
  assert.equal(m.motivo, 'Recepción T-000001: llegó a Her-Vaz desde Don David');
  assert.equal(m.recibe, 'Vendedor El Inge');
  assert.equal(m.destinoId, HER_VAZ);
  assert.equal(m.sucursalBase, 'El Inge');
});

test('cancelación: los pares regresan al origen y queda "Cancelación T-x: regresan a O"', async () => {
  const { contenedor, encargado } = await preparar();
  const { traspaso: enviado } = await enviarTraspaso(contenedor, encargado, { destino: EL_INGE, sku: 'DD-1067', talla: 29, pares: 4 });
  assert.equal(await existencia(contenedor, 'DD-1067', DON_DAVID, 29), 2);
  const { traspaso } = await cancelarTraspaso(contenedor, encargado, enviado.folio);
  assert.equal(traspaso.estado, 'Cancelado');
  assert.equal(traspaso.color, 'rojo');
  assert.equal(traspaso.cancelacion.usuario, 'encargado');
  assert.equal(await existencia(contenedor, 'DD-1067', DON_DAVID, 29), 6);
  assert.equal(await existencia(contenedor, 'DD-1067', EL_INGE, 29), 0);
  assert.equal((await movimientos(contenedor))[0].motivo, 'Cancelación T-000001: regresan a Don David');
});

test('permisos 4.2: recibe solo el destino (o admin); cancela solo el origen (o admin)', async () => {
  const { contenedor, admin, encargado, vendedor, vendedorEnHerVaz } = await preparar();
  const enviar = async () => (await enviarTraspaso(contenedor, encargado, { destino: HER_VAZ, sku: 'DD-1045', talla: 25, pares: 1 })).traspaso.folio;
  const t1 = await enviar();
  await assert.rejects(recibirTraspaso(contenedor, vendedor, t1), errorCon('sin_permiso')); // El Inge
  await assert.rejects(recibirTraspaso(contenedor, encargado, t1), errorCon('sin_permiso')); // es el origen
  await assert.rejects(cancelarTraspaso(contenedor, vendedor, t1), errorCon('sin_permiso')); // El Inge no es el origen
  await assert.rejects(cancelarTraspaso(contenedor, vendedorEnHerVaz, t1), errorCon('sin_permiso')); // el destino no cancela
  assert.equal((await contenedor.repos.traspasos.obtener(t1)).estado, 'En tránsito');
  // admin hace ambas cosas
  assert.equal((await recibirTraspaso(contenedor, admin, t1)).traspaso.recepcion.sucursalBase, 'Todas');
  const t2 = await enviar();
  assert.equal((await cancelarTraspaso(contenedor, admin, t2)).traspaso.estado, 'Cancelado');
  // folio inexistente → 404
  await assert.rejects(recibirTraspaso(contenedor, admin, 'T-999999'), errorCon('no_encontrado'));
});

test('doble recepción rechazada (409 "Este traspaso ya fue recibido.") y sin sumar dos veces', async () => {
  const { contenedor, encargado, vendedorEnHerVaz, admin } = await preparar();
  const { traspaso } = await enviarTraspaso(contenedor, encargado, { destino: HER_VAZ, sku: 'DD-1045', talla: 25, pares: 2 });
  const antes = await existencia(contenedor, 'DD-1045', HER_VAZ, 25); // 3
  const resultados = await Promise.allSettled([recibirTraspaso(contenedor, vendedorEnHerVaz, traspaso.folio), recibirTraspaso(contenedor, admin, traspaso.folio)]);
  assert.equal(resultados.filter((r) => r.status === 'fulfilled').length, 1);
  const rechazo = resultados.find((r) => r.status === 'rejected').reason;
  assert.equal(rechazo.tipo, 'conflicto');
  assert.equal(rechazo.message, 'Este traspaso ya fue recibido.');
  assert.equal(await existencia(contenedor, 'DD-1045', HER_VAZ, 25), antes + 2);
  await assert.rejects(cancelarTraspaso(contenedor, admin, traspaso.folio), errorCon('conflicto', /^Este traspaso ya fue recibido\.$/));

  const { traspaso: otro } = await enviarTraspaso(contenedor, encargado, { destino: HER_VAZ, sku: 'DD-1045', talla: 25, pares: 1 });
  await cancelarTraspaso(contenedor, encargado, otro.folio);
  await assert.rejects(recibirTraspaso(contenedor, admin, otro.folio), errorCon('conflicto', /^Este traspaso ya fue cancelado\.$/));
  await assert.rejects(cancelarTraspaso(contenedor, encargado, otro.folio), errorCon('conflicto', /cancelado/));
});

test('invariante: pares en sucursales + en tránsito no cambian con envíos, recepciones ni cancelaciones', async () => {
  const { contenedor, admin, encargado, vendedorEnHerVaz } = await preparar();
  const inicial = await paresTotales(contenedor, 'DD-1110');
  const a = (await enviarTraspaso(contenedor, encargado, { destino: HER_VAZ, sku: 'DD-1110', talla: 28, pares: 4 })).traspaso.folio;
  assert.equal(await paresTotales(contenedor, 'DD-1110'), inicial);
  const b = (await enviarTraspaso(contenedor, admin, { origen: EL_INGE, destino: DON_DAVID, sku: 'DD-1110', talla: 29, pares: 8 })).traspaso.folio;
  assert.equal(await paresTotales(contenedor, 'DD-1110'), inicial);
  await recibirTraspaso(contenedor, vendedorEnHerVaz, a);
  assert.equal(await paresTotales(contenedor, 'DD-1110'), inicial);
  await cancelarTraspaso(contenedor, admin, b);
  assert.equal(await paresTotales(contenedor, 'DD-1110'), inicial);
  // un envío rechazado tampoco cambia nada
  await assert.rejects(enviarTraspaso(contenedor, encargado, { destino: HER_VAZ, sku: 'DD-1110', talla: 28, pares: 99 }));
  assert.equal(await paresTotales(contenedor, 'DD-1110'), inicial);
});

test('escenario 14: Don David → Her-Vaz en tránsito; El Inge no recibe; Her-Vaz recibe y suma; otro cancelado regresa', async () => {
  const { contenedor, encargado, vendedor, vendedorEnHerVaz } = await preparar();
  const origenAntes = await existencia(contenedor, 'DD-1110', DON_DAVID, 28); // 6
  const destinoAntes = await existencia(contenedor, 'DD-1110', HER_VAZ, 28); // 8
  const { traspaso } = await enviarTraspaso(contenedor, encargado, { destino: HER_VAZ, sku: 'DD-1110', talla: 28, pares: 2 });
  assert.equal(traspaso.estado, 'En tránsito');
  assert.equal(await existencia(contenedor, 'DD-1110', DON_DAVID, 28), origenAntes - 2);

  const comoVendedorInge = (await listarTraspasos(contenedor, vendedor)).traspasos[0];
  assert.equal(comoVendedorInge.puedeRecibir, false);
  await assert.rejects(recibirTraspaso(contenedor, vendedor, traspaso.folio), errorCon('sin_permiso'));

  const comoHerVaz = (await listarTraspasos(contenedor, vendedorEnHerVaz)).traspasos[0];
  assert.equal(comoHerVaz.puedeRecibir, true);
  await recibirTraspaso(contenedor, vendedorEnHerVaz, traspaso.folio);
  assert.equal(await existencia(contenedor, 'DD-1110', HER_VAZ, 28), destinoAntes + 2);

  const { traspaso: otro } = await enviarTraspaso(contenedor, encargado, { destino: HER_VAZ, sku: 'DD-1110', talla: 27, pares: 1 });
  await cancelarTraspaso(contenedor, encargado, otro.folio);
  assert.equal(await existencia(contenedor, 'DD-1110', DON_DAVID, 27), 5);
  const r = await listarTraspasos(contenedor, encargado);
  assert.deepEqual(r.traspasos.map((t) => [t.folio, t.estado]), [['T-000002', 'Cancelado'], ['T-000001', 'Recibido']]);
  assert.equal(r.enTransito, 0);
});

// ───────────────────────── consultas ─────────────────────────

test('listarTraspasos: todos para todo el personal, más reciente primero, conteo en tránsito y filtro por estado', async () => {
  const { contenedor, admin, encargado, vendedor, cliente } = await preparar();
  await enviarTraspaso(contenedor, encargado, { destino: HER_VAZ, sku: 'DD-1110', talla: 27, pares: 1 });
  await enviarTraspaso(contenedor, admin, { origen: HER_VAZ, destino: EL_INGE, sku: 'DD-1110', talla: 30, pares: 1 });
  await enviarTraspaso(contenedor, encargado, { destino: EL_INGE, sku: 'DD-1110', talla: 27, pares: 1 });
  await cancelarTraspaso(contenedor, admin, 'T-000003');

  const r = await listarTraspasos(contenedor, vendedor); // El Inge ve también los de Don David → Her-Vaz
  assert.deepEqual(r.traspasos.map((t) => t.folio), ['T-000003', 'T-000002', 'T-000001']);
  assert.equal(r.enTransito, 2);
  assert.deepEqual(r.traspasos.map((t) => t.puedeRecibir), [false, true, false]);
  assert.ok(r.traspasos.every((t) => t.puedeCancelar === false));

  const soloTransito = await listarTraspasos(contenedor, vendedor, { estado: 'En tránsito' });
  assert.deepEqual(soloTransito.traspasos.map((t) => t.folio), ['T-000002', 'T-000001']);
  assert.equal(soloTransito.enTransito, 2);
  assert.deepEqual((await listarTraspasos(contenedor, vendedor, { estado: 'Cancelado' })).traspasos.map((t) => t.folio), ['T-000003']);
  assert.equal((await listarTraspasos(contenedor, vendedor, { estado: 'Recibido' })).traspasos.length, 0);
  assert.equal((await listarTraspasos(contenedor, vendedor, { estado: 'otro' })).filtros.estado, 'todos');
  await assert.rejects(listarTraspasos(contenedor, cliente), errorCon('sin_permiso'));
});

test('prepararEnvio: admin elige cualquier origen; encargado fijo; destinos solo activos; modelos con existencia', async () => {
  const { contenedor, admin, encargado } = await preparar();
  const a = await prepararEnvio(contenedor, admin);
  assert.equal(a.origenInicial, DON_DAVID);
  assert.deepEqual(a.origenes.map((s) => s.nombre).sort(), ['Cerrada', 'Don David', 'El Inge', 'Her-Vaz']);
  assert.deepEqual(a.destinos.map((s) => s.nombre).sort(), ['Don David', 'El Inge', 'Her-Vaz']);
  assert.ok(!a.modelos[String(HER_VAZ)].some((m) => m.sku === 'DD-1067'), 'Her-Vaz no tiene DD-1067');

  const e = await prepararEnvio(contenedor, encargado);
  assert.equal(e.origenInicial, DON_DAVID);
  assert.deepEqual(e.origenes.map((s) => s.id), [DON_DAVID]);
  assert.deepEqual(Object.keys(e.modelos), [String(DON_DAVID)]);
  const roper = e.modelos[String(DON_DAVID)].find((m) => m.sku === 'DD-1110');
  assert.deepEqual(roper, { sku: 'DD-1110', nombre: 'Bota Roper Piel Miel', tallas: [{ talla: 27, pares: 5 }, { talla: 28, pares: 6 }] });
  assert.ok(!e.modelos[String(DON_DAVID)].some((m) => m.sku === 'DD-1130'), 'sin existencia → no aparece');
  // tras enviar los 5 pares de la talla 27, la talla desaparece de las opciones
  await enviarTraspaso(contenedor, encargado, { destino: HER_VAZ, sku: 'DD-1110', talla: 27, pares: 5 });
  const despues = (await prepararEnvio(contenedor, encargado)).modelos[String(DON_DAVID)].find((m) => m.sku === 'DD-1110');
  assert.deepEqual(despues.tallas, [{ talla: 28, pares: 6 }]);
});
