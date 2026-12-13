// Caso de uso aplicarOperaciones (agente 13, §12): lote mixto, reenvío idempotente (no duplica), existencia
// insuficiente rechazada sin afectar a las demás, usuario distinto rechazado, forma del cuerpo y de cada operación.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { aplicarOperaciones, MAXIMO_POR_LOTE } from '../../../src/aplicacion/casos-uso/sincronizacion/aplicarOperaciones.js';
import { solicitarApartado } from '../../../src/aplicacion/casos-uso/apartados/index.js';
import { crearContexto } from '../../../src/aplicacion/comun/contexto.js';
import { crearContenedorDePrueba } from '../autenticacion/_infra.js';

const EL_INGE = 2;
const HER_VAZ = 3;

async function contextoDe(contenedor, usuario, sucursalTrabajoId) {
  const u = await contenedor.repos.usuarios.buscarPorUsuario(usuario);
  return crearContexto(contenedor.repos, {
    usuario: { id: u.id, usuario: u.usuario, nombre: u.nombre, rol: u.rol, sucursalId: u.sucursalId },
    sucursalTrabajoId: sucursalTrabajoId ?? u.sucursalId,
  });
}

async function preparar() {
  const { contenedor } = await crearContenedorDePrueba();
  return {
    contenedor,
    vendedor: await contextoDe(contenedor, 'vendedor'), // El Inge
    encargadoHV: await contextoDe(contenedor, 'encargado', HER_VAZ),
    admin: await contextoDe(contenedor, 'admin'),
    cliente: await contextoDe(contenedor, 'cliente1'),
  };
}

const existencia = async (c, sku, suc, talla) => (await c.repos.existencias.obtener(sku, suc, talla))?.pares ?? 0;
const ventas = async (c) => c.repos.ventas.listar({});
const movimientos = async (c) => (await c.repos.movimientos.listar({ limite: 1000 })).elementos;

const opVenta = (usuario, datos = {}) => ({
  idOperacion: randomUUID(),
  tipo: 'venta',
  usuario,
  sucursalId: datos.sucursalId ?? EL_INGE,
  creadaEn: new Date().toISOString(),
  datos: { sucursalId: EL_INGE, formaPago: 'Efectivo', partidas: [{ sku: 'DD-1110', talla: 27, pares: 1 }], ...datos },
});

const opApartado = (tipo, usuario, folio, datos = {}) => ({
  idOperacion: randomUUID(),
  tipo,
  usuario,
  sucursalId: HER_VAZ,
  creadaEn: new Date().toISOString(),
  folio,
  datos: { folio, ...datos },
});

test('lote mixto: venta + confirmación + anticipo + extensión del mismo apartado, en orden → todas aplicadas', async () => {
  const { contenedor, encargadoHV, cliente } = await preparar();
  const { apartado } = await solicitarApartado(contenedor, cliente, { sku: 'DD-1110', sucursalId: HER_VAZ, talla: 30, pares: 1 });
  const antesVenta = await existencia(contenedor, 'DD-1110', HER_VAZ, 28);
  const antesApartado = await existencia(contenedor, 'DD-1110', HER_VAZ, 30);

  const lote = [
    opVenta('encargado', { sucursalId: HER_VAZ, partidas: [{ sku: 'DD-1110', talla: 28, pares: 1 }] }),
    opApartado('confirmacion', 'encargado', apartado.folio),
    opApartado('anticipo', 'encargado', apartado.folio, { monto: apartado.anticipoSugerido, formaPago: 'Efectivo' }),
    opApartado('extension', 'encargado', apartado.folio),
  ];
  const r = await aplicarOperaciones(contenedor, encargadoHV, { operaciones: lote });

  assert.equal(r.length, 4);
  assert.deepEqual(r.map((x) => x.idOperacion), lote.map((o) => o.idOperacion), 'mismo orden');
  assert.ok(r.every((x) => x.resultado === 'aplicada'), JSON.stringify(r));
  assert.match(r[0].folio, /^V-\d{6}$/);
  assert.equal(r[1].folio, apartado.folio);
  assert.equal(await existencia(contenedor, 'DD-1110', HER_VAZ, 28), antesVenta - 1);
  assert.equal(await existencia(contenedor, 'DD-1110', HER_VAZ, 30), antesApartado - 1, 'el anticipo separó el par');
  const final = await contenedor.repos.apartados.obtener(apartado.folio);
  assert.equal(final.estado, 'Apartado');
  assert.equal(final.extendido, true);
  // Los movimientos los genera el servidor al aplicar (§12).
  const motivos = (await movimientos(contenedor)).map((m) => m.motivo);
  assert.ok(motivos.includes('Venta en mostrador'));
  assert.ok(motivos.some((m) => m.startsWith('Confirmó el apartado')));
});

test('reenvío del mismo lote: mismos resultados y folios, nada se aplica dos veces', async () => {
  const { contenedor, vendedor } = await preparar();
  const lote = [opVenta('vendedor'), opVenta('vendedor', { partidas: [{ sku: 'DD-1110', talla: 26, pares: 2 }] })];
  const antes27 = await existencia(contenedor, 'DD-1110', EL_INGE, 27);
  const antes26 = await existencia(contenedor, 'DD-1110', EL_INGE, 26);

  const primera = await aplicarOperaciones(contenedor, vendedor, { operaciones: lote });
  const nVentas = (await ventas(contenedor)).length;
  const nMovs = (await movimientos(contenedor)).length;
  const folioV = await contenedor.repos.folios.actual('V');

  const segunda = await aplicarOperaciones(contenedor, vendedor, { operaciones: lote });
  // Con el id en mayúsculas también es la misma operación.
  const tercera = await aplicarOperaciones(contenedor, vendedor, { operaciones: lote.map((o) => ({ ...o, idOperacion: o.idOperacion.toUpperCase() })) });

  assert.deepEqual(segunda, primera);
  assert.deepEqual(tercera.map((x) => x.folio), primera.map((x) => x.folio));
  assert.ok(primera.every((x) => x.resultado === 'aplicada'));
  assert.equal((await ventas(contenedor)).length, nVentas);
  assert.equal((await movimientos(contenedor)).length, nMovs);
  assert.equal(await contenedor.repos.folios.actual('V'), folioV);
  assert.equal(await existencia(contenedor, 'DD-1110', EL_INGE, 27), antes27 - 1);
  assert.equal(await existencia(contenedor, 'DD-1110', EL_INGE, 26), antes26 - 2);
});

test('existencia insuficiente: esa venta queda rechazada (M-VE-02) y las demás del lote se aplican', async () => {
  const { contenedor, vendedor } = await preparar();
  const disponibles = await existencia(contenedor, 'DD-1110', EL_INGE, 27);
  const lote = [
    opVenta('vendedor'),
    opVenta('vendedor', { partidas: [{ sku: 'DD-1110', talla: 27, pares: disponibles + 5 }] }),
    opVenta('vendedor', { partidas: [{ sku: 'DD-1110', talla: 26, pares: 1 }] }),
  ];
  const r = await aplicarOperaciones(contenedor, vendedor, { operaciones: lote });

  assert.deepEqual(r.map((x) => x.resultado), ['aplicada', 'rechazada', 'aplicada']);
  assert.equal(r[1].error.tipo, 'conflicto');
  assert.match(r[1].error.mensaje, /Ya no hay existencia suficiente/);
  assert.equal(r[1].folio, undefined);
  assert.equal(await existencia(contenedor, 'DD-1110', EL_INGE, 27), disponibles - 1);
  // Folios consecutivos sin hueco: la rechazada no consumió folio.
  const [a, , c] = r;
  assert.equal(Number(c.folio.slice(2)) - Number(a.folio.slice(2)), 1);
  // Reenviar la rechazada devuelve el mismo rechazo aunque ahora alcanzara.
  const otraVez = await aplicarOperaciones(contenedor, vendedor, { operaciones: [lote[1]] });
  assert.deepEqual(otraVez[0], r[1]);
});

test('usuario distinto: la operación de otro usuario se rechaza sin aplicarse; las propias sí', async () => {
  const { contenedor, vendedor, admin } = await preparar();
  const antes = await existencia(contenedor, 'DD-1110', EL_INGE, 27);
  const ajena = opVenta('encargado');
  const r = await aplicarOperaciones(contenedor, vendedor, { operaciones: [ajena, opVenta('VENDEDOR')] });
  assert.equal(r[0].resultado, 'rechazada');
  assert.equal(r[0].error.tipo, 'sin_permiso');
  assert.equal(r[1].resultado, 'aplicada', 'el usuario no distingue mayúsculas');
  assert.equal(await existencia(contenedor, 'DD-1110', EL_INGE, 27), antes - 1);
  assert.equal(await contenedor.repos.operaciones.obtener(ajena.idOperacion), null, 'el rechazo por identidad no se guarda');

  // Un idOperacion que ya registró otro usuario no se reutiliza ni se revela.
  const delVendedor = opVenta('vendedor');
  await aplicarOperaciones(contenedor, vendedor, { operaciones: [delVendedor] });
  const robada = await aplicarOperaciones(contenedor, admin, { operaciones: [{ ...delVendedor, usuario: 'admin' }] });
  assert.equal(robada[0].resultado, 'rechazada');
  assert.equal(robada[0].error.tipo, 'sin_permiso');
  assert.equal(robada[0].folio, undefined);
});

test('vendedor que cambió "Trabajando en": la venta de otra sucursal se rechaza (403) y no se guarda; al volver se aplica', async () => {
  const { contenedor } = await preparar();
  const enHerVaz = await contextoDe(contenedor, 'vendedor', HER_VAZ);
  const op = opVenta('vendedor'); // registrada en El Inge
  const r = await aplicarOperaciones(contenedor, enHerVaz, { operaciones: [op] });
  assert.equal(r[0].resultado, 'rechazada');
  assert.equal(r[0].error.tipo, 'sin_permiso');
  const enElInge = await contextoDe(contenedor, 'vendedor', EL_INGE);
  const otra = await aplicarOperaciones(contenedor, enElInge, { operaciones: [op] });
  assert.equal(otra[0].resultado, 'aplicada');
});

test('forma: cuerpo sin operaciones o lote grande → ErrorValidacion; operación mal formada → rechazada sin detener el lote', async () => {
  const { contenedor, vendedor, cliente } = await preparar();
  await assert.rejects(aplicarOperaciones(contenedor, vendedor, {}), { tipo: 'validacion' });
  await assert.rejects(aplicarOperaciones(contenedor, vendedor, { operaciones: 'x' }), { tipo: 'validacion' });
  await assert.rejects(
    aplicarOperaciones(contenedor, vendedor, { operaciones: Array.from({ length: MAXIMO_POR_LOTE + 1 }, () => opVenta('vendedor')) }),
    { tipo: 'validacion' },
  );
  await assert.rejects(aplicarOperaciones(contenedor, cliente, { operaciones: [] }), { tipo: 'sin_permiso' });

  const r = await aplicarOperaciones(contenedor, vendedor, {
    operaciones: [
      { ...opVenta('vendedor'), tipo: 'traspaso' },
      { ...opVenta('vendedor'), idOperacion: 'no-es-uuid' },
      { ...opVenta('vendedor'), datos: null },
      null,
      opVenta('vendedor', { formaPago: 'Trueque' }),
      opVenta('vendedor'),
    ],
  });
  assert.deepEqual(r.map((x) => x.resultado), ['rechazada', 'rechazada', 'rechazada', 'rechazada', 'rechazada', 'aplicada']);
  assert.ok(r.slice(0, 5).every((x) => x.error.tipo === 'validacion'));
  assert.deepEqual(await aplicarOperaciones(contenedor, vendedor, { operaciones: [] }), []);
});

test('error técnico en una operación: rechazada "interno", se registra y no detiene las siguientes', async () => {
  const { contenedor, vendedor } = await preparar();
  const errores = [];
  const original = contenedor.repos.operaciones.obtener;
  let llamadas = 0;
  contenedor.repos.operaciones.obtener = async (id) => {
    llamadas += 1;
    if (llamadas === 1) throw new Error('falla de disco');
    return original.call(contenedor.repos.operaciones, id);
  };
  try {
    const r = await aplicarOperaciones(contenedor, vendedor, { operaciones: [opVenta('vendedor'), opVenta('vendedor')] }, { registrarError: (e) => errores.push(e) });
    assert.equal(r[0].resultado, 'rechazada');
    assert.equal(r[0].error.tipo, 'interno');
    assert.doesNotMatch(r[0].error.mensaje, /disco/);
    assert.equal(r[1].resultado, 'aplicada');
    assert.equal(errores.length, 1);
  } finally {
    contenedor.repos.operaciones.obtener = original;
  }
});

test('entrega y cancelación desde la cola: la entrega devuelve el folio del apartado y el de la venta', async () => {
  const { contenedor, encargadoHV, cliente } = await preparar();
  const a1 = (await solicitarApartado(contenedor, cliente, { sku: 'DD-1110', sucursalId: HER_VAZ, talla: 30, pares: 1 })).apartado;
  const a2 = (await solicitarApartado(contenedor, cliente, { sku: 'DD-1110', sucursalId: HER_VAZ, talla: 28, pares: 1 })).apartado;
  const r = await aplicarOperaciones(contenedor, encargadoHV, {
    operaciones: [
      opApartado('entrega', 'encargado', a1.folio, { formaPago: 'Efectivo' }),
      opApartado('cancelacion', 'encargado', a2.folio),
      opApartado('cancelacion', 'encargado', a2.folio), // otro id: el apartado ya está cancelado → M-AP-07
    ],
  });
  assert.equal(r[0].resultado, 'aplicada');
  assert.equal(r[0].folio, a1.folio);
  assert.match(r[0].ventaFolio, /^V-\d{6}$/);
  assert.equal(r[1].resultado, 'aplicada');
  assert.equal(r[2].resultado, 'rechazada');
  assert.equal(r[2].error.tipo, 'conflicto');
  assert.equal((await contenedor.repos.apartados.obtener(a1.folio)).estado, 'Recogido');
});
