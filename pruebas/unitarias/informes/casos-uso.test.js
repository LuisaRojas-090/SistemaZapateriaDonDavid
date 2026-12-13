// Casos de uso de Informes (agente 12) con reloj fijo y datos controlados: ventas de hoy y de ayer (incluida una
// de las 23:59 de ayer en México), anticipo de hoy, apartado vencido que no cuenta, stock crítico con 0 y 4 pares
// que no cuentan, encargado que solo ve su sucursal, ranking con empate en pares, CSV y permisos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BOM,
  consultarReporte,
  consultarResumen,
  generarCsvReporte,
  celdaCsv,
} from '../../../src/aplicacion/casos-uso/informes/index.js';
import { crearContexto } from '../../../src/aplicacion/comun/contexto.js';
import { crearContenedorDePrueba } from '../autenticacion/_infra.js';

const DON_DAVID = 1;
const EL_INGE = 2;
const HER_VAZ = 3;
const CLIENTE = 4; // cliente1 (de _infra de Autenticación)
const AHORA = new Date('2026-12-13T18:00:00.000Z'); // 12:00 del 13/12/2026 en Ciudad de México

async function contextoDe(contenedor, usuario, sucursalTrabajoId) {
  const u = await contenedor.repos.usuarios.buscarPorUsuario(usuario);
  return crearContexto(contenedor.repos, {
    usuario: { id: u.id, usuario: u.usuario, nombre: u.nombre, rol: u.rol, sucursalId: u.sucursalId },
    sucursalTrabajoId: sucursalTrabajoId ?? u.sucursalId,
  });
}

const partida = (sku, nombre, talla, pares, precioUnitario) => ({ sku, nombre, talla, pares, precioUnitario });
const venta = (folio, sucursalId, formaPago, fecha, partidas, extra = {}) => ({ folio, sucursalId, usuarioId: 1, formaPago, fecha, partidas, ...extra });
const apartado = (folio, estado, pares, sucursalId, fechaLimite, extra = {}) => ({
  folio, clienteId: CLIENTE, sku: 'DD-1110', nombre: 'Bota Roper Piel Miel', talla: 27, pares, sucursalId,
  total: 1299 * pares, anticipoSugerido: 195 * pares, estado, fechaSolicitud: '2026-12-01T00:00:00.000Z', fechaLimite, historial: [], ...extra,
});

/** Datos controlados (ver encabezado). Devuelve contexto de cada rol. */
async function preparar() {
  const { contenedor } = await crearContenedorDePrueba();
  const { repos } = contenedor;
  // Hoy (13/12 en México):
  await repos.ventas.crear(venta('V-000001', DON_DAVID, 'Efectivo', '2026-12-13T15:00:00.000Z', [partida('DD-1110', 'Bota Roper Piel Miel', 27, 1, 1299), partida('DD-1045', 'Mocasín Piel Clásico', 25, 2, 899)]));
  await repos.ventas.crear(venta('V-000002', HER_VAZ, 'Tarjeta de débito', '2026-12-13T16:00:00.000Z', [partida('DD-1301', 'Tenis de Fútbol Rápido', 26, 1, 749)]));
  await repos.ventas.crear(venta('V-000003', DON_DAVID, 'Transferencia', '2026-12-13T17:30:00.000Z', [partida('DD-1140', 'Botín Rodeo Punta Cuadrada', 26, 1, 1450.5)], { origen: 'Apartado', apartadoFolio: 'AP-000009', total: 1255.5 }));
  // Ayer: 23:59 del 12/12 en México (05:59 UTC del 13) y una de la tarde del 12.
  await repos.ventas.crear(venta('V-000004', DON_DAVID, 'Efectivo', '2026-12-13T05:59:00.000Z', [partida('DD-1110', 'Bota Roper Piel Miel', 28, 1, 1299)]));
  await repos.ventas.crear(venta('V-000005', HER_VAZ, 'Efectivo', '2026-12-12T20:00:00.000Z', [partida('DD-1045', 'Mocasín Piel Clásico', 26, 1, 899)]));
  // Hace 20 días (entra en 30, no en 7):
  await repos.ventas.crear(venta('V-000006', EL_INGE, 'Efectivo', '2026-11-23T18:00:00.000Z', [partida('DD-1201', 'Guarache Tradicional Bordado', 25, 3, 450)]));
  // Anticipos: hoy (Don David y Her-Vaz) y ayer (no cuenta).
  await repos.anticipos.crear({ apartadoFolio: 'AP-000001', sucursalId: DON_DAVID, usuarioId: 1, monto: 195, formaPago: 'Efectivo', fecha: '2026-12-13T16:30:00.000Z' });
  await repos.anticipos.crear({ apartadoFolio: 'AP-000005', sucursalId: HER_VAZ, usuarioId: 1, monto: 300, formaPago: 'Efectivo', fecha: '2026-12-13T17:00:00.000Z' });
  await repos.anticipos.crear({ apartadoFolio: 'AP-000002', sucursalId: DON_DAVID, usuarioId: 1, monto: 500, formaPago: 'Efectivo', fecha: '2026-12-12T17:00:00.000Z' });
  // Apartados: Confirmada 1 + Apartado 2 vigentes en Don David; Apartado 4 vencido (no cuenta); Registrada 5 (no cuenta en pares, sí en pendientes); Her-Vaz Confirmada 1.
  await repos.apartados.crear(apartado('AP-000001', 'Confirmada', 1, DON_DAVID, '2026-12-31T06:00:00.000Z'));
  await repos.apartados.crear(apartado('AP-000002', 'Apartado', 2, DON_DAVID, '2026-12-31T06:00:00.000Z', { anticipoPagado: 500, paresSeparados: true }));
  await repos.apartados.crear(apartado('AP-000003', 'Apartado', 4, DON_DAVID, '2026-12-10T06:00:00.000Z', { anticipoPagado: 800, paresSeparados: true }));
  await repos.apartados.crear(apartado('AP-000004', 'Registrada', 5, DON_DAVID, '2026-12-31T06:00:00.000Z'));
  await repos.apartados.crear(apartado('AP-000005', 'Confirmada', 1, HER_VAZ, '2026-12-31T06:00:00.000Z'));
  // Traspasos en tránsito: uno hacia Don David y otro hacia Her-Vaz; uno recibido (no cuenta).
  await repos.traspasos.crear({ folio: 'T-000001', origenId: HER_VAZ, destinoId: DON_DAVID, sku: 'DD-1110', nombre: 'Bota', talla: 27, pares: 1, estado: 'En tránsito' });
  await repos.traspasos.crear({ folio: 'T-000002', origenId: DON_DAVID, destinoId: HER_VAZ, sku: 'DD-1110', nombre: 'Bota', talla: 27, pares: 1, estado: 'En tránsito' });
  await repos.traspasos.crear({ folio: 'T-000003', origenId: HER_VAZ, destinoId: DON_DAVID, sku: 'DD-1110', nombre: 'Bota', talla: 27, pares: 1, estado: 'Recibido' });
  return {
    contenedor,
    admin: await contextoDe(contenedor, 'admin'),
    encargado: await contextoDe(contenedor, 'encargado'), // Don David
    encargadoEnHerVaz: await contextoDe(contenedor, 'encargado', HER_VAZ),
    vendedor: await contextoDe(contenedor, 'vendedor'),
    cliente: await contextoDe(contenedor, 'cliente1'),
  };
}

/** Deja el modelo con exactamente `pares` en la sucursal (en una sola talla). */
async function fijarTotal(repos, sku, sucursalId, pares) {
  const filas = await repos.existencias.listar({ sku, sucursalId });
  assert.ok(filas.length, `la semilla debe tener ${sku} en ${sucursalId}`);
  for (const [i, f] of filas.entries()) await repos.existencias.fijar(sku, sucursalId, f.talla, i === 0 ? pares : 0);
}

const sinPermiso = (e) => e.tipo === 'sin_permiso';

test('resumen del admin: dinero vendido hoy cuenta solo ventas del día calendario en México (no las 23:59 de ayer)', async () => {
  const { contenedor, admin } = await preparar();
  const r = await consultarResumen(contenedor, admin, AHORA);
  // V-1: 1299 + 1798 = 3097 · V-2: 749 · V-3: 1255.5 (venta por saldo de apartado)
  assert.equal(r.indicadores.dineroVendidoHoy, 5101.5);
  assert.equal(r.alcance, 'Todas las sucursales');
  assert.equal(r.generado, AHORA.toISOString());
  assert.deepEqual(r.ventasHoy.map((v) => [v.folio, v.sku, v.pares, v.subtotal]), [
    ['V-000003', 'DD-1140', 1, 1450.5],
    ['V-000002', 'DD-1301', 1, 749],
    ['V-000001', 'DD-1110', 1, 1299],
    ['V-000001', 'DD-1045', 2, 1798],
  ]);
  assert.equal(r.ventasHoy[0].articulo, 'Botín Rodeo Punta Cuadrada');
  assert.equal(r.ventasHoy[0].sucursal, 'Don David');
});

test('corte de caja = ventas del día + anticipos del día, agrupado por sucursal, concepto y forma de pago', async () => {
  const { contenedor, admin } = await preparar();
  const r = await consultarResumen(contenedor, admin, AHORA);
  assert.deepEqual(
    r.corteDeCaja.filas.map((f) => [f.sucursal, f.concepto, f.formaPago, f.tickets, f.total]),
    [
      ['Don David', 'Venta', 'Efectivo', 1, 3097],
      ['Don David', 'Venta', 'Transferencia', 1, 1255.5],
      ['Don David', 'Anticipo', 'Efectivo', 1, 195],
      ['Her-Vaz', 'Venta', 'Tarjeta de débito', 1, 749],
      ['Her-Vaz', 'Anticipo', 'Efectivo', 1, 300],
    ],
  );
  const anticiposHoy = 195 + 300;
  assert.equal(r.corteDeCaja.totalGeneral, r.indicadores.dineroVendidoHoy + anticiposHoy, 'los totales cuadran');
  assert.equal(r.corteDeCaja.ticketsTotales, 5);
  assert.equal(r.corteDeCaja.filas.reduce((s, f) => s + f.total, 0), r.corteDeCaja.totalGeneral);
});

test('productos en apartado: Confirmada + Apartado no vencidos; el vencido no cuenta y la revisión 6.6 lo cierra', async () => {
  const { contenedor, admin } = await preparar();
  const r = await consultarResumen(contenedor, admin, AHORA);
  assert.equal(r.indicadores.paresEnApartado, 1 + 2 + 1); // AP-1, AP-2 (Don David) y AP-5 (Her-Vaz)
  assert.equal((await contenedor.repos.apartados.obtener('AP-000003')).estado, 'Vencido');
  // Pendientes: Registrada, WhatsApp abierto y Confirmada (AP-1, AP-4, AP-5).
  assert.equal(r.accesos.apartadosPendientes, 3);
  assert.equal(r.accesos.traspasosPorRecibir, 2, 'admin: todos los en tránsito');
});

test('el encargado solo ve su sucursal de trabajo en todo el resumen', async () => {
  const { contenedor, encargado, encargadoEnHerVaz } = await preparar();
  const r = await consultarResumen(contenedor, encargado, AHORA);
  assert.equal(r.alcance, 'Don David');
  assert.equal(r.indicadores.dineroVendidoHoy, 3097 + 1255.5);
  assert.equal(r.indicadores.paresEnApartado, 3);
  assert.ok(r.corteDeCaja.filas.every((f) => f.sucursal === 'Don David'));
  assert.equal(r.corteDeCaja.totalGeneral, 3097 + 1255.5 + 195);
  assert.ok(r.ventasHoy.every((v) => v.sucursal === 'Don David'));
  assert.ok(r.stockCritico.every((s) => s.sucursalId === DON_DAVID));
  // Todo el historial de Don David: DD-1110 2 pares ($2,598, V-1 y V-4) empata con DD-1045 2 pares ($1,798) y gana por importe.
  assert.deepEqual(r.top3.map((t) => [t.sku, t.pares]), [['DD-1110', 2], ['DD-1045', 2], ['DD-1140', 1]], 'top 3 solo con ventas de Don David');
  assert.equal(r.accesos.apartadosPendientes, 2); // AP-1 y AP-4
  assert.equal(r.accesos.traspasosPorRecibir, 1); // T-1 hacia Don David

  const h = await consultarResumen(contenedor, encargadoEnHerVaz, AHORA);
  assert.equal(h.alcance, 'Her-Vaz');
  assert.equal(h.indicadores.dineroVendidoHoy, 749);
  assert.equal(h.accesos.traspasosPorRecibir, 1); // T-2 hacia Her-Vaz
  assert.ok(h.corteDeCaja.filas.every((f) => f.sucursal === 'Her-Vaz'));
});

test('stock crítico: 1 a 3 pares por modelo y sucursal; 0 y 4 pares no cuentan', async () => {
  const { contenedor, admin, encargado } = await preparar();
  const { repos } = contenedor;
  assert.equal((await consultarResumen(contenedor, admin, AHORA)).indicadores.alertasStockCritico, 0, 'la semilla no tiene stock crítico');
  await fijarTotal(repos, 'DD-1202', DON_DAVID, 3);
  await fijarTotal(repos, 'DD-1110', DON_DAVID, 1);
  await fijarTotal(repos, 'DD-1045', DON_DAVID, 0);
  await fijarTotal(repos, 'DD-1201', DON_DAVID, 4);
  const herVazFilas = await repos.existencias.listar({ sucursalId: HER_VAZ, conPares: true });
  await fijarTotal(repos, herVazFilas[0].sku, HER_VAZ, 2);

  const r = await consultarResumen(contenedor, admin, AHORA);
  assert.equal(r.indicadores.alertasStockCritico, 3);
  assert.deepEqual(r.stockCritico.map((s) => [s.sku, s.sucursal, s.pares]), [
    ['DD-1110', 'Don David', 1],
    [herVazFilas[0].sku, 'Her-Vaz', 2],
    ['DD-1202', 'Don David', 3],
  ]);
  assert.equal(r.stockCritico[0].marca, 'Yukon');
  const e = await consultarResumen(contenedor, encargado, AHORA);
  assert.equal(e.indicadores.alertasStockCritico, 2);
});

test('ranking: orden por pares, luego importe y luego SKU (empate en pares)', async () => {
  const { contenedor } = await crearContenedorDePrueba();
  const { repos } = contenedor;
  const admin = await contextoDe(contenedor, 'admin');
  await repos.ventas.crear(venta('V-000001', DON_DAVID, 'Efectivo', '2026-12-13T15:00:00.000Z', [partida('DD-1045', 'Mocasín', 25, 2, 899), partida('DD-1110', 'Bota', 27, 2, 1299)]));
  await repos.ventas.crear(venta('V-000002', DON_DAVID, 'Efectivo', '2026-12-13T15:10:00.000Z', [partida('DD-1201', 'Guarache', 25, 2, 899), partida('DD-1301', 'Tenis', 25, 3, 100)]));
  const { ranking } = await consultarReporte(contenedor, admin, 'hoy', AHORA);
  assert.deepEqual(ranking.map((r) => [r.posicion, r.sku, r.pares, r.importe]), [
    [1, 'DD-1301', 3, 300],
    [2, 'DD-1110', 2, 2598],
    [3, 'DD-1045', 2, 1798],
    [4, 'DD-1201', 2, 1798],
  ]);
  const { top3 } = await consultarResumen(contenedor, admin, AHORA);
  assert.deepEqual(top3.map((t) => t.sku), ['DD-1301', 'DD-1110', 'DD-1045']);
});

test('reporte por periodo: hoy desde las 00:00, 7 y 30 días, todo; periodo inválido = hoy; línea informativa', async () => {
  const { contenedor, admin, encargado } = await preparar();
  const hoy = await consultarReporte(contenedor, admin, 'hoy', AHORA);
  assert.deepEqual(hoy.totales, { vendido: 5101.5, tickets: 3, pares: 5 });
  assert.equal(hoy.linea, 'Hoy · Todas las sucursales · generado 13/12/2026 12:00');
  assert.equal(hoy.ranking.length, 4);
  assert.equal(hoy.ventas.length, 3);
  const quien = await contenedor.repos.usuarios.obtener(1);
  assert.equal(hoy.ventas[0].registro, quien.nombre, 'Venta con el nombre de quien cobró');
  assert.equal(hoy.ventas[0].sucursal, 'Don David');

  const siete = await consultarReporte(contenedor, admin, '7', AHORA);
  assert.deepEqual(siete.totales, { vendido: 5101.5 + 1299 + 899, tickets: 5, pares: 7 });
  assert.equal(siete.etiqueta, 'Últimos 7 días');
  const treinta = await consultarReporte(contenedor, admin, '30', AHORA);
  assert.equal(treinta.totales.tickets, 6);
  const todo = await consultarReporte(contenedor, admin, 'todo', AHORA);
  assert.equal(todo.totales.tickets, 6);
  assert.equal(todo.desde, null);

  const invalido = await consultarReporte(contenedor, admin, '<script>', AHORA);
  assert.equal(invalido.periodo, 'hoy');

  const enc = await consultarReporte(contenedor, encargado, '30', AHORA);
  assert.equal(enc.linea, 'Últimos 30 días · Don David · generado 13/12/2026 12:00');
  assert.ok(enc.ventas.every((v) => v.sucursalId === DON_DAVID));
  assert.deepEqual(enc.totales, { vendido: 3097 + 1255.5 + 1299, tickets: 3, pares: 5 });
});

test('top 10 en pantalla; el CSV lleva el ranking completo', async () => {
  const { contenedor } = await crearContenedorDePrueba();
  const admin = await contextoDe(contenedor, 'admin');
  const partidas = Array.from({ length: 12 }, (_, i) => partida(`XX-${String(i + 1).padStart(2, '0')}`, `Modelo ${i + 1}`, 25, 12 - i, 100));
  await contenedor.repos.ventas.crear(venta('V-000001', DON_DAVID, 'Efectivo', '2026-12-13T15:00:00.000Z', partidas));
  const r = await consultarReporte(contenedor, admin, 'hoy', AHORA);
  assert.equal(r.ranking.length, 10);
  const { contenido } = await generarCsvReporte(contenedor, admin, 'hoy', AHORA);
  assert.match(contenido, /^12,"XX-12"/m);
});

test('CSV: BOM, comas, comillas dobles escapadas, \\r\\n, acentos, secciones y nombre del archivo', async () => {
  const { contenedor, admin } = await preparar();
  await contenedor.repos.ventas.crear(venta('V-000010', HER_VAZ, 'Efectivo', '2026-12-13T17:45:00.000Z', [partida('DD-1130', 'Bota "Avestruz", grabada', 27, 1, 100)]));
  const { nombreArchivo, contenido, periodo } = await generarCsvReporte(contenedor, admin, '30', AHORA);
  assert.equal(nombreArchivo, 'reporte-ventas-2026-12-13.csv');
  assert.equal(periodo, '30');
  assert.ok(contenido.startsWith(BOM));
  const lineas = contenido.slice(1).split('\r\n');
  assert.equal(lineas.at(-1), '', 'termina con \\r\\n');
  assert.ok(!contenido.slice(1).replace(/\r\n/g, '').includes('\n'), 'sin saltos sueltos');
  assert.equal(lineas[0], '"Zapatería Don David — Reporte de ventas"');
  assert.equal(lineas[1], '"Periodo","Últimos 30 días"');
  assert.equal(lineas[2], '"Sucursal","Todas las sucursales"');
  assert.equal(lineas[3], '"Generado","13/12/2026 12:00"');
  assert.ok(lineas.includes('"MÁS VENDIDOS"'));
  assert.ok(lineas.includes('"Posición","SKU","Modelo","Marca","Pares","Importe"'));
  assert.ok(lineas.includes('"VENTAS DEL PERIODO"'));
  assert.ok(lineas.includes('"Folio","Fecha","Sucursal","SKU","Artículo","Talla","Cantidad","Subtotal","Forma de pago","Registró"'));
  assert.ok(contenido.includes('"Tenis de Fútbol Rápido"'));
  assert.ok(contenido.includes('"Botín Rodeo Punta Cuadrada"'));
  assert.ok(contenido.includes('"Bota ""Avestruz"", grabada"'), 'comillas duplicadas y la coma no parte la celda');
  assert.ok(lineas.some((l) => l.startsWith('"V-000003","13/12/2026 11:30","Don David","DD-1140","Botín Rodeo Punta Cuadrada",26,1,1450.5,"Transferencia"')));
});

test('celdaCsv: números sin comillas y protección contra fórmulas', () => {
  assert.equal(celdaCsv(1299.5), '1299.5');
  assert.equal(celdaCsv('=HIPERVINCULO("x")'), `"'=HIPERVINCULO(""x"")"`);
  assert.equal(celdaCsv('-3'), `"'-3"`);
  assert.equal(celdaCsv(null), '');
});

test('permisos: vendedor y cliente no ven Informes (403)', async () => {
  const { contenedor, vendedor, cliente } = await preparar();
  await assert.rejects(consultarResumen(contenedor, vendedor, AHORA), sinPermiso);
  await assert.rejects(consultarReporte(contenedor, cliente, 'hoy', AHORA), sinPermiso);
  await assert.rejects(generarCsvReporte(contenedor, vendedor, 'hoy', AHORA), sinPermiso);
  await assert.rejects(consultarResumen(contenedor, null, AHORA), sinPermiso);
});

test('sin ventas: indicadores en cero y listas vacías', async () => {
  const { contenedor } = await crearContenedorDePrueba();
  const admin = await contextoDe(contenedor, 'admin');
  const r = await consultarResumen(contenedor, admin, AHORA);
  assert.deepEqual(r.indicadores, { dineroVendidoHoy: 0, paresEnApartado: 0, alertasStockCritico: 0 });
  assert.deepEqual(r.top3, []);
  assert.deepEqual(r.corteDeCaja, { filas: [], totalGeneral: 0, ticketsTotales: 0 });
  assert.deepEqual(r.ventasHoy, []);
});
