// Prueba de equivalencia de Informes: modo simulado contra PostgreSQL (backend/07).
//
//   node --import dotenv/config --test --test-concurrency=1 pruebas/postgres/informes-equivalencia.test.js
//
// 1. Arranca DOS contenedores con la misma semilla y las mismas cuentas extra (cliente1, inactivo, sucursal 4
//    "Cerrada" inactiva): uno simulado (en memoria) y uno sobre la base de pruebas. Los dos comparten el MISMO
//    reloj controlable, que empieza en una fecha fija.
// 2. Genera 300 operaciones aleatorias REPRODUCIBLES (PRNG mulberry32 con semilla fija; los idOperacion también
//    salen del PRNG): ventas (a veces sin existencia suficiente), apartados de punta a punta (solicitud, WhatsApp,
//    confirmación, anticipos, entrega, extensión, cancelación), traspasos (envío, recepción, cancelación), ajustes
//    de existencia (incluida la sucursal inactiva) y avances del reloj (algunos dejan el reloj a 1 ms de la
//    medianoche de Ciudad de México para probar el borde del día). Cada operación se aplica con los CASOS DE USO
//    reales en los dos modos y su resultado (folio o error) debe coincidir.
// 3. Cada 25 operaciones y al final compara campo por campo, para admin y para el encargado en cada sucursal:
//    el resumen K1, el reporte de los 4 periodos (top 10 y completo), el CSV de "todo" y los 5 métodos del puerto
//    con varios filtros de sucursal. También comprueba la invariante del corte (ventas + anticipos).
// Sin DATABASE_URL_PRUEBAS se omite.
import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';

const url = process.env.DATABASE_URL_PRUEBAS;
const SEMILLA = 20261214;
const OPERACIONES = 300;
const CADA = 25;
const INICIO = '2026-11-20T14:00:00.000Z'; // 08:00 en Ciudad de México
const HORA = 60 * 60 * 1000;

if (!url) {
  test.skip('Informes · equivalencia simulado ↔ postgres (falta DATABASE_URL_PRUEBAS)');
} else {
  const { crearContenedorOperaciones, cerrarContenedoresOperaciones } = await import('./apoyo-operaciones.js');
  const { cerrarInfraDePrueba } = await import('./infra-de-prueba.js');
  const { crearContenedorDePrueba } = await import('../unitarias/autenticacion/_infra.js');
  const { crearContexto } = await import('../../src/aplicacion/comun/contexto.js');
  const pdv = await import('../../src/aplicacion/casos-uso/punto-de-venta/index.js');
  const ap = await import('../../src/aplicacion/casos-uso/apartados/index.js');
  const tr = await import('../../src/aplicacion/casos-uso/traspasos/index.js');
  const inf = await import('../../src/aplicacion/casos-uso/informes/index.js');
  const { FORMAS_PAGO } = await import('../../src/dominio/entidades/venta.js');
  const { inicioDelDia, rangoPeriodo } = await import('../../src/dominio/reglas-negocio/fechas.js');

  after(async () => {
    await cerrarContenedoresOperaciones();
    await cerrarInfraDePrueba();
  });

  // ── Azar reproducible ───────────────────────────────────────────────────────────────────────
  function mulberry32(semilla) {
    let a = semilla >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const crearAzar = (semilla) => {
    const r = mulberry32(semilla);
    const azar = {
      r,
      entero: (min, max) => min + Math.floor(r() * (max - min + 1)),
      uno: (lista) => lista[Math.floor(r() * lista.length)],
      uuid() {
        const h = Array.from({ length: 32 }, () => Math.floor(r() * 16).toString(16)).join('');
        return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
      },
    };
    return azar;
  };

  const relojFijo = (inicio) => {
    let t = Date.parse(inicio);
    return { ahora: () => new Date(t), avanzar: (ms) => { t += ms; } };
  };

  /** Resultado comparable de una operación: folio si salió bien; clase, mensaje y campos si falló. */
  async function resultado(fn) {
    try {
      const r = await fn();
      return { ok: true, folio: r?.venta?.folio ?? r?.apartado?.folio ?? r?.traspaso?.folio ?? r?.folio ?? null };
    } catch (error) {
      if (error?.code === 'ERR_ASSERTION' || !error?.constructor?.name?.startsWith('Error')) throw error;
      return { ok: false, tipo: error.constructor.name, mensaje: error.message, campos: error.campos ?? null };
    }
  }

  async function prepararModos(reloj) {
    const sim = (await crearContenedorDePrueba({ reloj })).contenedor;
    const { contenedor: pg, infra } = await crearContenedorOperaciones({ reloj });
    // apoyo-operaciones suelta las conexiones inactivas a los 250 ms (sus suites abren muchos contenedores). Aquí
    // hay solo dos y cada resumen lanza ~10 consultas a la vez: reconectar en cada ráfaga llegaba a superar los
    // 5 s de connectionTimeoutMillis en Docker sobre Windows. Se vuelve al valor de la app.
    infra.pool.options.idleTimeoutMillis = 30_000;
    const contextos = async (c) => {
      const de = async (usuario, sucursalTrabajoId) => {
        const u = await c.repos.usuarios.buscarPorUsuario(usuario);
        return crearContexto(c.repos, {
          usuario: { id: u.id, usuario: u.usuario, nombre: u.nombre, rol: u.rol, sucursalId: u.sucursalId },
          sucursalTrabajoId: sucursalTrabajoId ?? u.sucursalId,
        });
      };
      const sucursales = await c.repos.sucursales.listar({ soloActivas: true });
      const activas = sucursales.filter((s) => s.activa).map((s) => s.id);
      return {
        admin: await de('admin'),
        vendedor: await de('vendedor'),
        cliente: await de('cliente1'),
        // El encargado puede cambiar "Trabajando en" a cualquier sucursal activa (6.10).
        encargados: Object.fromEntries(await Promise.all(activas.map(async (id) => [id, await de('encargado', id)]))),
        activas,
      };
    };
    return { sim, pg, ctx: { sim: await contextos(sim), pg: await contextos(pg) } };
  }

  // ── Comparación completa ────────────────────────────────────────────────────────────────────
  const FILTROS_PUERTO = [{}, { sucursalIds: null }, { sucursalIds: [1] }, { sucursalIds: ['3'] }, { sucursalIds: [2, 3] }, { sucursalIds: [4] }, { sucursalIds: [] }];

  async function compararTodo(modos, reloj, etiqueta, cuenta) {
    const ahora = reloj.ahora();
    const iguales = (pg, sim, que) => {
      assert.deepStrictEqual(pg, sim, `${etiqueta} · ${que}`);
      cuenta.comparaciones += 1;
    };
    const vistas = [['admin', modos.ctx.sim.admin, modos.ctx.pg.admin]];
    for (const id of modos.ctx.sim.activas) vistas.push([`encargado@${id}`, modos.ctx.sim.encargados[id], modos.ctx.pg.encargados[id]]);

    for (const [quien, cs, cp] of vistas) {
      const rs = await inf.consultarResumen(modos.sim, cs);
      const rp = await inf.consultarResumen(modos.pg, cp);
      iguales(rp, rs, `resumen ${quien}`);
      // Invariante del corte: total del día = dinero vendido hoy + anticipos de hoy.
      const anticipos = rp.corteDeCaja.filas.filter((f) => f.concepto === 'Anticipo').reduce((s, f) => s + Math.round(f.total * 100), 0);
      assert.equal(Math.round(rp.corteDeCaja.totalGeneral * 100), Math.round(rp.indicadores.dineroVendidoHoy * 100) + anticipos, `${etiqueta} · corte cuadra (${quien})`);
      if (quien !== 'admin') {
        const nombre = cp.sucursalTrabajo.nombre;
        assert.ok(rp.corteDeCaja.filas.every((f) => f.sucursal === nombre), `${etiqueta} · corte solo de ${nombre}`);
        assert.ok(rp.ventasHoy.every((f) => f.sucursal === nombre), `${etiqueta} · ventas solo de ${nombre}`);
        assert.ok(rp.stockCritico.every((f) => f.sucursal === nombre), `${etiqueta} · stock solo de ${nombre}`);
      }
      for (const periodo of ['hoy', '7', '30', 'todo']) {
        iguales(await inf.consultarReporte(modos.pg, cp, periodo), await inf.consultarReporte(modos.sim, cs, periodo), `reporte ${periodo} ${quien}`);
        iguales(await inf.consultarReporteCompleto(modos.pg, cp, periodo), await inf.consultarReporteCompleto(modos.sim, cs, periodo), `reporte completo ${periodo} ${quien}`);
      }
      iguales(await inf.generarCsvReporte(modos.pg, cp, 'todo'), await inf.generarCsvReporte(modos.sim, cs, 'todo'), `CSV todo ${quien}`);
    }

    // Puerto directo, con filtros de sucursal que la pantalla no usa (lista vacía, inactiva, ids en texto).
    const rangos = ['hoy', '7', '30', 'todo'].map((p) => rangoPeriodo(p, ahora));
    for (const f of FILTROS_PUERTO) {
      const [is, ip] = [modos.sim.repos.informes, modos.pg.repos.informes];
      for (const { desde, hasta } of rangos) {
        const filtro = { ...f, desde, hasta };
        iguales(await ip.totalesVentas(filtro), await is.totalesVentas(filtro), `totalesVentas ${JSON.stringify(filtro)}`);
        iguales(await ip.corteDeCaja(filtro), await is.corteDeCaja(filtro), `corteDeCaja ${JSON.stringify(filtro)}`);
        iguales(await ip.rankingProductos({ ...filtro, limite: 1000 }), await is.rankingProductos({ ...filtro, limite: 1000 }), `ranking ${JSON.stringify(filtro)}`);
      }
      iguales(await ip.rankingProductos(f), await is.rankingProductos(f), `ranking (limite por omisión) ${JSON.stringify(f)}`);
      iguales(await ip.paresEnApartado({ ...f, ahora: ahora.toISOString() }), await is.paresEnApartado({ ...f, ahora: ahora.toISOString() }), `paresEnApartado ${JSON.stringify(f)}`);
      iguales(await ip.stockCritico(f), await is.stockCritico(f), `stockCritico ${JSON.stringify(f)}`);
    }
  }

  // ── Generador de operaciones ────────────────────────────────────────────────────────────────
  /**
   * Elige la siguiente operación leyendo el estado del SIMULADO (el de PostgreSQL debe ser igual) y devuelve
   * `{ tipo, aplicar(contenedor, contextos) }`. Todo lo que depende del azar se decide aquí, una sola vez.
   */
  async function siguienteOperacion(azar, modos, reloj) {
    const { repos } = modos.sim;
    const activas = modos.ctx.sim.activas;
    const x = azar.r();

    if (x < 0.15) {
      if (azar.r() < 0.25) {
        // Deja el reloj a 1 ms de la medianoche local: la siguiente venta cae en el último instante del día.
        const manana = inicioDelDia(new Date(reloj.ahora().getTime() + 24 * HORA));
        const ms = Date.parse(manana) - 1 - reloj.ahora().getTime();
        return { tipo: 'reloj→23:59:59.999', local: true, aplicar: () => reloj.avanzar(Math.max(ms, 1)) };
      }
      const ms = azar.entero(1, 48 * 60) * 60 * 1000; // 1 min a 48 h
      return { tipo: 'reloj', local: true, aplicar: () => reloj.avanzar(ms) };
    }

    if (x < 0.5) {
      // Venta de mostrador: 1 a 3 partidas con existencia; 1 de cada 12 pide más de lo que hay (M-VE-02).
      const quien = azar.uno(['admin', 'encargado', 'vendedor']);
      const sucursalId = quien === 'vendedor' ? modos.ctx.sim.vendedor.sucursalTrabajo.id : azar.uno(activas);
      const filas = await repos.existencias.listar({ sucursalId, conPares: true });
      if (!filas.length) return null;
      const partidas = [];
      for (let i = azar.entero(1, 3); i > 0; i -= 1) {
        const e = azar.uno(filas);
        partidas.push({ sku: e.sku, talla: e.talla, pares: azar.r() < 1 / 12 ? e.pares + 1 : azar.entero(1, Math.min(e.pares, 3)) });
      }
      const datos = { sucursalId, formaPago: azar.uno(FORMAS_PAGO), partidas, idOperacion: azar.uuid() };
      return {
        tipo: 'venta',
        aplicar: (c, k) => pdv.registrarVenta(c, quien === 'admin' ? k.admin : quien === 'vendedor' ? k.vendedor : k.encargados[sucursalId], datos),
      };
    }

    if (x < 0.62) {
      const filas = (await repos.existencias.listar({ conPares: true })).filter((e) => activas.includes(e.sucursalId));
      if (!filas.length) return null;
      const e = azar.uno(filas);
      const datos = { sku: e.sku, sucursalId: e.sucursalId, talla: e.talla, pares: azar.entero(1, Math.min(e.pares, 2)) };
      return { tipo: 'apartado.solicitar', aplicar: (c, k) => ap.solicitarApartado(c, k.cliente, datos) };
    }

    if (x < 0.82) {
      const vivos = (await repos.apartados.listar({})).filter((a) => ['Registrada', 'WhatsApp abierto', 'Confirmada', 'Apartado'].includes(a.estado));
      if (!vivos.length) return null;
      const a = azar.uno(vivos);
      const folio = a.folio;
      const usarAdmin = azar.r() < 0.7;
      const quien = (k) => (usarAdmin ? k.admin : k.encargados[a.sucursalId] ?? k.admin);
      const y = azar.r();
      const forma = azar.uno(FORMAS_PAGO);
      const id = azar.uuid();
      const cancelar = { tipo: 'apartado.cancelar', aplicar: (c, k) => ap.cancelarApartado(c, quien(k), { folio, idOperacion: id }) };
      const extender = { tipo: 'apartado.extender', aplicar: (c, k) => ap.extenderPlazo(c, quien(k), { folio, idOperacion: id }) };
      const confirmar = { tipo: 'apartado.confirmar', aplicar: (c, k) => ap.confirmarApartado(c, quien(k), { folio, idOperacion: id }) };
      // Anticipo (6.1; solo antes de quedar "Apartado"): el sugerido, el total o un monto en centavos entre los dos.
      const z = azar.r();
      const monto = z < 0.6 ? a.anticipoSugerido : z < 0.8 ? a.total : azar.entero(Math.round(a.anticipoSugerido * 100), Math.round(a.total * 100)) / 100;
      const anticipo = { tipo: 'apartado.anticipo', aplicar: (c, k) => ap.registrarAnticipo(c, quien(k), { folio, monto, formaPago: forma, idOperacion: id }) };
      if (a.estado === 'Registrada') {
        if (y < 0.3) return { tipo: 'apartado.whatsapp', aplicar: (c, k) => ap.marcarWhatsAppAbierto(c, k.cliente, { folio }) };
        if (y < 0.6) return confirmar;
        return y < 0.9 ? anticipo : cancelar;
      }
      if (a.estado === 'WhatsApp abierto') return y < 0.5 ? confirmar : y < 0.9 ? anticipo : cancelar;
      if (a.estado === 'Confirmada') return y < 0.7 ? anticipo : y < 0.8 ? extender : cancelar;
      if (y < 0.65) return { tipo: 'apartado.entregar', aplicar: (c, k) => ap.entregarApartado(c, quien(k), { folio, formaPago: forma, idOperacion: id }) };
      return y < 0.85 ? extender : cancelar;
    }

    if (x < 0.94) {
      const enTransito = await repos.traspasos.listar({ estado: 'En tránsito' });
      if (enTransito.length && azar.r() < 0.5) {
        const t = azar.uno(enTransito);
        if (azar.r() < 0.8) return { tipo: 'traspaso.recibir', aplicar: (c, k) => tr.recibirTraspaso(c, k.admin, t.folio) };
        return { tipo: 'traspaso.cancelar', aplicar: (c, k) => tr.cancelarTraspaso(c, k.admin, t.folio) };
      }
      const filas = (await repos.existencias.listar({ conPares: true })).filter((e) => activas.includes(e.sucursalId));
      const e = azar.uno(filas);
      const destino = azar.uno(activas.filter((s) => s !== e.sucursalId));
      const datos = { origen: e.sucursalId, destino, sku: e.sku, talla: e.talla, pares: azar.entero(1, Math.min(e.pares, 2)) };
      return { tipo: 'traspaso.enviar', aplicar: (c, k) => tr.enviarTraspaso(c, k.admin, datos) };
    }

    // Ajuste directo de existencia (0 a 4 pares) para mover el stock crítico, también en la sucursal inactiva.
    const productos = await repos.productos.listar();
    const p = azar.uno(productos);
    const sucursalId = azar.uno([1, 2, 3, 4]);
    const talla = azar.uno(p.tallas.length ? p.tallas : [25]);
    const pares = azar.entero(0, 4);
    return { tipo: 'existencia.fijar', aplicar: (c) => c.repos.existencias.fijar(p.sku, sucursalId, talla, pares) };
  }

  describe('Informes · equivalencia simulado ↔ postgres', () => {
    test(`${OPERACIONES} operaciones aleatorias (semilla ${SEMILLA}): resumen, 4 periodos, CSV y puerto idénticos`, { timeout: 600_000 }, async (t) => {
      const reloj = relojFijo(INICIO);
      const modos = await prepararModos(reloj);
      assert.deepStrictEqual(modos.ctx.pg.activas, modos.ctx.sim.activas);
      const azar = crearAzar(SEMILLA);
      const cuenta = { comparaciones: 0, porTipo: {}, errores: {} };

      await compararTodo(modos, reloj, 'semilla', cuenta);
      let aplicadas = 0;
      while (aplicadas < OPERACIONES) {
        const op = await siguienteOperacion(azar, modos, reloj);
        if (!op) continue;
        aplicadas += 1;
        cuenta.porTipo[op.tipo] = (cuenta.porTipo[op.tipo] ?? 0) + 1;
        if (op.local) {
          op.aplicar();
        } else {
          const rs = await resultado(() => op.aplicar(modos.sim, modos.ctx.sim));
          const rp = await resultado(() => op.aplicar(modos.pg, modos.ctx.pg));
          assert.deepStrictEqual(rp, rs, `operación ${aplicadas} (${op.tipo}) dio otro resultado`);
          if (!rs.ok) cuenta.errores[`${op.tipo}: ${rs.tipo}`] = (cuenta.errores[`${op.tipo}: ${rs.tipo}`] ?? 0) + 1;
        }
        if (aplicadas % CADA === 0) await compararTodo(modos, reloj, `tras ${aplicadas} operaciones`, cuenta);
      }

      const totales = await modos.pg.repos.informes.totalesVentas({});
      const anticipos = await modos.pg.repos.anticipos.listar({});
      t.diagnostic(`reloj final ${reloj.ahora().toISOString()} · ventas ${totales.tickets} · pares ${totales.pares} · anticipos ${anticipos.length}`);
      t.diagnostic(`operaciones por tipo ${JSON.stringify(cuenta.porTipo)}`);
      t.diagnostic(`rechazos (iguales en los dos modos) ${JSON.stringify(cuenta.errores)}`);
      t.diagnostic(`comparaciones campo por campo sin diferencias: ${cuenta.comparaciones}`);
      assert.ok(totales.tickets > 60, 'la secuencia debe generar ventas suficientes');
      assert.ok(anticipos.length > 10, 'la secuencia debe generar anticipos');
    });

    test('bordes: medianoche de Ciudad de México y empates del ranking (pares → importe → SKU)', async () => {
      // 13/12/2026 12:00 local = 18:00Z. La venta de las 23:59:59.999 del 12 (05:59:59.999Z del 13) es de AYER.
      const reloj = relojFijo('2026-12-12T18:00:00.000Z');
      const modos = await prepararModos(reloj);
      const vender = async (cuando, partidas, formaPago = 'Efectivo') => {
        reloj.avanzar(Date.parse(cuando) - reloj.ahora().getTime());
        const id = `00000000-0000-4000-a000-${String(Date.parse(cuando)).padStart(12, '0').slice(-12)}`;
        for (const [c, k] of [[modos.sim, modos.ctx.sim], [modos.pg, modos.ctx.pg]]) {
          await pdv.registrarVenta(c, k.admin, { sucursalId: 1, formaPago, partidas, idOperacion: id });
        }
      };
      // DD-1045 $899 y DD-1201 $650: 2 pares cada uno. Empatan en pares; gana el de mayor importe.
      await vender('2026-12-13T05:59:59.999Z', [{ sku: 'DD-1045', talla: 25, pares: 2 }]);
      await vender('2026-12-13T06:00:00.000Z', [{ sku: 'DD-1201', talla: 23, pares: 2 }], 'Transferencia');
      reloj.avanzar(Date.parse('2026-12-13T18:00:00.000Z') - reloj.ahora().getTime());

      const [rs, rp] = [await inf.consultarResumen(modos.sim, modos.ctx.sim.admin), await inf.consultarResumen(modos.pg, modos.ctx.pg.admin)];
      assert.deepStrictEqual(rp, rs);
      assert.equal(rp.indicadores.dineroVendidoHoy, 1300, 'solo cuenta la venta de las 00:00 locales');
      assert.deepEqual(rp.corteDeCaja.filas.map((f) => [f.concepto, f.formaPago, f.tickets, f.total]), [['Venta', 'Transferencia', 1, 1300]]);
      assert.deepEqual(rp.top3.slice(0, 2).map((r) => [r.posicion, r.sku, r.pares, r.importe]), [[1, 'DD-1045', 2, 1798], [2, 'DD-1201', 2, 1300]]);

      // Empate total en pares e importe: decide el SKU (orden "C" = localeCompare para [A-Z0-9-]).
      const ranking = async (c) => c.repos.informes.rankingProductos({ limite: 50 });
      await vender('2026-12-13T18:30:00.000Z', [{ sku: 'DD-1201', talla: 24, pares: 1 }, { sku: 'DD-1045', talla: 26, pares: 1 }]);
      const [ks, kp] = [await ranking(modos.sim), await ranking(modos.pg)];
      assert.deepStrictEqual(kp, ks);
      for (const periodo of ['hoy', '7', '30', 'todo']) {
        assert.deepStrictEqual(await inf.consultarReporte(modos.pg, modos.ctx.pg.admin, periodo), await inf.consultarReporte(modos.sim, modos.ctx.sim.admin, periodo), periodo);
      }
    });
  });
}
