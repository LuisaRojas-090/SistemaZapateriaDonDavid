// Pruebas de concurrencia, bloqueos y tarea de vencimientos de backend/06 contra PostgreSQL real.
//
//   node --import dotenv/config --test --test-concurrency=1 pruebas/postgres/operaciones.test.js
//
// Cada prueba usa los CASOS DE USO reales del frontend (no atajos en SQL) y, cuando importa, DOS instancias
// (dos pools distintos sobre la misma base, como dos servidores) para que las transacciones corran de verdad en
// conexiones paralelas. Se comprueban invariantes, no un orden de llegada: el que gane da igual, lo que importa
// es que nunca haya existencias negativas, pares separados o devueltos dos veces, traspasos recibidos dos veces,
// historial perdido ni folios repetidos o con huecos.
// Estrategia documentada en docs/contratos/postgres.md §14.3. Sin DATABASE_URL_PRUEBAS se omite.
import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as esperar } from 'node:timers/promises';

const url = process.env.DATABASE_URL_PRUEBAS;
const DIA = 24 * 60 * 60 * 1000;
const DON_DAVID = 1;
const EL_INGE = 2;
const HER_VAZ = 3;

if (!url) {
  test.skip('Operaciones · postgres (falta DATABASE_URL_PRUEBAS)');
} else {
  const apoyo = await import('./apoyo-operaciones.js');
  const { cerrarInfraDePrueba } = await import('./infra-de-prueba.js');
  const { crearContexto } = await import('../../src/aplicacion/comun/contexto.js');
  const pdv = await import('../../src/aplicacion/casos-uso/punto-de-venta/index.js');
  const ap = await import('../../src/aplicacion/casos-uso/apartados/index.js');
  const tr = await import('../../src/aplicacion/casos-uso/traspasos/index.js');
  const { crearTareaVencimientos, CLAVE_BLOQUEO_VENCIMIENTOS } = await import('../../src/infraestructura/tareas/vencimientos.js');
  const tareasApartados = (await import('../../src/presentacion/modulos/apartados/tareas.js')).default;

  after(async () => {
    await apoyo.cerrarContenedoresOperaciones();
    await cerrarInfraDePrueba();
  });

  // ── Ayudas ──────────────────────────────────────────────────────────────────────────────────
  const contextoDe = async (contenedor, usuario, sucursalTrabajoId) => {
    const u = await contenedor.repos.usuarios.buscarPorUsuario(usuario);
    return crearContexto(contenedor.repos, {
      usuario: { id: u.id, usuario: u.usuario, nombre: u.nombre, rol: u.rol, sucursalId: u.sucursalId },
      sucursalTrabajoId: sucursalTrabajoId ?? u.sucursalId,
    });
  };

  /** Dos instancias (A reinicia la base; B es otro pool sobre la misma base) con el mismo reloj. */
  async function dosInstancias() {
    const reloj = apoyo.crearReloj();
    const a = await apoyo.crearContenedorOperaciones({ reloj });
    const b = await apoyo.crearContenedorOperaciones({ reloj, reiniciar: false });
    return { reloj, a: a.contenedor, b: b.contenedor, infraA: a.infra, infraB: b.infra };
  }

  const pares = async (c, sku, suc, talla) => (await c.repos.existencias.obtener(sku, suc, talla))?.pares ?? 0;
  const movimientos = async (c) => (await c.repos.movimientos.listar()).elementos;
  const minimoPares = async (infra) => (await infra.pool.query('SELECT min(pares) AS m FROM existencias')).rows[0].m;
  const rechazos = (r) => r.filter((x) => x.status === 'rejected').map((x) => x.reason);
  const logros = (r) => r.filter((x) => x.status === 'fulfilled').map((x) => x.value);

  // ── Ventas y folios ─────────────────────────────────────────────────────────────────────────
  describe('Ventas y folios bajo concurrencia', { concurrency: 1 }, () => {
    test('escenario 13: dos ventas del último par en dos instancias → una 201, otra M-VE-02; nada negativo ni a medias', async () => {
      const { a, b, infraA } = await dosInstancias();
      await a.repos.existencias.fijar('DD-1110', EL_INGE, 27, 1);
      const [va, vb] = [await contextoDe(a, 'vendedor'), await contextoDe(b, 'vendedor')];
      const vender = (c, ctx) => pdv.registrarVenta(c, ctx, { sucursalId: EL_INGE, formaPago: 'Efectivo', partidas: [{ sku: 'DD-1110', talla: 27, pares: 1 }], idOperacion: randomUUID() });
      const r = await Promise.allSettled([vender(a, va), vender(b, vb)]);
      assert.equal(logros(r).length, 1);
      assert.equal(rechazos(r)[0].tipo, 'conflicto');
      assert.match(rechazos(r)[0].message, /Ya no hay existencia suficiente/);
      assert.equal(await pares(a, 'DD-1110', EL_INGE, 27), 0);
      assert.ok((await minimoPares(infraA)) >= 0);
      assert.deepEqual((await a.repos.ventas.listar()).map((v) => v.folio), ['V-000001'], 'el rechazo no consume folio');
      assert.equal(await a.repos.folios.actual('V'), 1);
      assert.equal((await movimientos(a)).filter((m) => m.tipo === 'Venta').length, 1, 'el rechazo no deja movimiento');
    });

    test('20 ventas en paralelo (10 por instancia, 20 conexiones): folios V-000001…V-000020 sin huecos ni repetidos', async () => {
      const { a, b, infraA } = await dosInstancias();
      await a.repos.existencias.fijar('DD-1110', DON_DAVID, 27, 25);
      const [ca, cb] = [await contextoDe(a, 'admin'), await contextoDe(b, 'admin')];
      const vender = (c, ctx) =>
        pdv.registrarVenta(c, ctx, { sucursalId: DON_DAVID, formaPago: 'Efectivo', partidas: [{ sku: 'DD-1110', talla: 27, pares: 1 }], idOperacion: randomUUID() });
      const r = await Promise.allSettled(Array.from({ length: 20 }, (_, i) => (i % 2 ? vender(a, ca) : vender(b, cb))));
      assert.deepEqual(rechazos(r), []);
      const folios = logros(r).map((x) => x.venta.folio).sort();
      assert.deepEqual(folios, Array.from({ length: 20 }, (_, i) => `V-${String(i + 1).padStart(6, '0')}`));
      assert.equal(await a.repos.folios.actual('V'), 20);
      assert.equal(await pares(a, 'DD-1110', DON_DAVID, 27), 5);
      assert.equal((await movimientos(a)).filter((m) => m.tipo === 'Venta').length, 20);
      assert.ok((await minimoPares(infraA)) >= 0);
      // Las ventas se confirman en el orden de sus folios (el bloqueo del contador dura hasta el COMMIT).
      const listadas = await a.repos.ventas.listar();
      assert.equal(listadas.length, 20);
      for (let i = 1; i < listadas.length; i++) assert.ok(new Date(listadas[i - 1].fecha) >= new Date(listadas[i].fecha));
    });

    test('tickets con las mismas 2 partidas en orden inverso, a la vez (6 rondas): todos se aplican, sin negativos', async () => {
      // registrarVenta descuenta en orden (sku, talla), no en el del ticket. Antes de ese cambio, [A, B] y [B, A]
      // se interbloqueaban (40P01) en casi todas las rondas y solo el reintento de la unidad las salvaba (E06-8).
      const { a, b, infraA } = await dosInstancias();
      await a.repos.existencias.fijar('DD-1110', DON_DAVID, 27, 50);
      await a.repos.existencias.fijar('DD-1045', DON_DAVID, 25, 50);
      const [ca, cb] = [await contextoDe(a, 'admin'), await contextoDe(b, 'admin')];
      const A = { sku: 'DD-1110', talla: 27, pares: 1 };
      const B = { sku: 'DD-1045', talla: 25, pares: 1 };
      const vender = (c, ctx, partidas) => pdv.registrarVenta(c, ctx, { sucursalId: DON_DAVID, formaPago: 'Efectivo', partidas, idOperacion: randomUUID() });
      for (let i = 0; i < 6; i++) {
        const r = await Promise.allSettled([vender(a, ca, [A, B]), vender(b, cb, [B, A])]);
        assert.deepEqual(rechazos(r).map((e) => e.message), []);
      }
      assert.equal(await pares(a, 'DD-1110', DON_DAVID, 27), 38);
      assert.equal(await pares(a, 'DD-1045', DON_DAVID, 25), 38);
      assert.equal(await a.repos.folios.actual('V'), 12);
      assert.ok((await minimoPares(infraA)) >= 0);
    });

    test('venta de 2 partidas donde la segunda no alcanza: no queda NADA (ni la primera, ni folio, ni movimiento)', async () => {
      const { a } = await dosInstancias();
      const ctx = await contextoDe(a, 'admin');
      const antes = await pares(a, 'DD-1110', DON_DAVID, 27);
      await assert.rejects(
        pdv.registrarVenta(a, ctx, { sucursalId: DON_DAVID, formaPago: 'Efectivo', idOperacion: randomUUID(), partidas: [{ sku: 'DD-1110', talla: 27, pares: 1 }, { sku: 'DD-1045', talla: 25, pares: 99 }] }),
        (e) => e.tipo === 'conflicto',
      );
      assert.equal(await pares(a, 'DD-1110', DON_DAVID, 27), antes);
      assert.equal(await a.repos.folios.actual('V'), 0);
      assert.equal((await a.repos.ventas.listar()).length, 0);
      assert.equal((await a.repos.movimientos.listar()).total, 0);
    });
  });

  // ── Apartados ───────────────────────────────────────────────────────────────────────────────
  describe('Apartados bajo concurrencia', { concurrency: 1 }, () => {
    const pedir = (c, ctx) => ap.solicitarApartado(c, ctx, { sku: 'DD-1110', sucursalId: HER_VAZ, talla: 30, pares: 1 });

    test('anticipo y cancelación simultáneos del mismo apartado (8 rondas): pares separados/devueltos una vez, historial completo', async () => {
      const { a, b } = await dosInstancias();
      const cliente = await contextoDe(a, 'cliente1');
      const [adminA, adminB] = [await contextoDe(a, 'admin'), await contextoDe(b, 'admin')];
      const inicial = await pares(a, 'DD-1110', HER_VAZ, 30);
      const resultados = { anticipoPrimero: 0, cancelacionPrimero: 0 };
      for (let ronda = 0; ronda < 8; ronda++) {
        const { apartado } = await pedir(a, cliente);
        await ap.confirmarApartado(a, adminA, { folio: apartado.folio });
        const anticipo = ap.registrarAnticipo(a, adminA, { folio: apartado.folio, monto: apartado.anticipoSugerido, formaPago: 'Efectivo', idOperacion: randomUUID() });
        const cancelacion = ap.cancelarApartado(b, adminB, { folio: apartado.folio, idOperacion: randomUUID() });
        const [ra, rc] = await Promise.allSettled([anticipo, cancelacion]);
        assert.equal(rc.status, 'fulfilled', `ronda ${ronda}: la cancelación siempre se aplica (${rc.reason?.message})`);

        const final = await a.repos.apartados.obtener(apartado.folio);
        assert.equal(final.estado, 'Cancelado');
        assert.equal(await pares(a, 'DD-1110', HER_VAZ, 30), inicial, `ronda ${ronda}: la existencia vuelve a la inicial`);
        const delFolio = (await movimientos(a)).filter((m) => m.motivo.includes(apartado.folio));
        const salidas = delFolio.filter((m) => m.tipo === 'Salida').length;
        const entradas = delFolio.filter((m) => m.tipo === 'Entrada').length;
        const anticipos = await a.repos.anticipos.listar({ apartadoFolio: apartado.folio });
        const acciones = final.historial.map((h) => h.accion);
        if (ra.status === 'fulfilled') {
          resultados.anticipoPrimero += 1;
          assert.deepEqual([salidas, entradas, anticipos.length], [1, 1, 1], 'separó una vez y devolvió una vez');
          assert.ok(acciones.some((x) => x.startsWith('Recibió anticipo')), `historial sin el anticipo: ${acciones}`);
          assert.ok(acciones.includes('Canceló el apartado'), `historial sin la cancelación: ${acciones}`);
        } else {
          resultados.cancelacionPrimero += 1;
          assert.equal(ra.reason.tipo, 'conflicto');
          assert.match(ra.reason.message, /ya no admite esa acción \(estado: Cancelado\)/);
          assert.deepEqual([salidas, entradas, anticipos.length], [0, 0, 0]);
        }
        assert.equal(acciones.at(-1) === 'Canceló el apartado' || acciones.at(-2) === 'Canceló el apartado', true);
      }
      // Informativo: con qué frecuencia ganó cada una (las dos ramas son correctas).
      console.log(`[06] anticipo vs cancelación: ${JSON.stringify(resultados)}`);
    });

    test('la misma solicitud enviada 5 veces a la vez (dos instancias): un solo folio; las demás "Ya tenías esta solicitud"', async () => {
      const { a, b } = await dosInstancias();
      const [ca, cb] = [await contextoDe(a, 'cliente1'), await contextoDe(b, 'cliente1')];
      const r = await Promise.allSettled([pedir(a, ca), pedir(b, cb), pedir(a, ca), pedir(b, cb), pedir(a, ca)]);
      assert.deepEqual(rechazos(r), []);
      const folios = new Set(logros(r).map((x) => x.apartado.folio));
      assert.equal(folios.size, 1);
      assert.equal(logros(r).filter((x) => !x.duplicado).length, 1);
      assert.equal((await a.repos.apartados.listar({ clienteId: 4 })).length, 1);
      assert.equal(await a.repos.folios.actual('AP'), 1);
    });

    test('dos revisiones de vencimientos simultáneas (dos instancias, reloj +31 días): devuelve los pares y cuenta el incumplimiento UNA vez', async () => {
      const { a, b, reloj } = await dosInstancias();
      const cliente = await contextoDe(a, 'cliente1');
      const admin = await contextoDe(a, 'admin');
      const inicial = await pares(a, 'DD-1110', HER_VAZ, 30);
      const { apartado } = await pedir(a, cliente);
      await ap.registrarAnticipo(a, admin, { folio: apartado.folio, monto: apartado.anticipoSugerido, formaPago: 'Efectivo' });
      assert.equal(await pares(a, 'DD-1110', HER_VAZ, 30), inicial - 1);
      reloj.avanzar(31 * DIA);
      // Directo al caso de uso, SIN el bloqueo consultivo de la tarea: prueba la defensa de las filas.
      const r = await Promise.allSettled([ap.revisarVencimientos(a), ap.revisarVencimientos(b), ap.revisarVencimientos(a)]);
      assert.deepEqual(rechazos(r), []);
      assert.deepEqual(logros(r).flatMap((x) => x.vencidos), [apartado.folio], 'solo una revisión lo vence');
      assert.equal(await pares(a, 'DD-1110', HER_VAZ, 30), inicial, 'los pares regresan una vez');
      const entradas = (await movimientos(a)).filter((m) => m.motivo === `Apartado vencido ${apartado.folio}`);
      assert.equal(entradas.length, 1);
      assert.deepEqual((await a.repos.clientes.obtener(4)).incumplimientos.map((i) => i.folio ?? i), [apartado.folio]);
      const final = await a.repos.apartados.obtener(apartado.folio);
      assert.equal(final.estado, 'Vencido');
      assert.equal(final.historial.filter((h) => h.accion === 'Venció por fecha límite').length, 1);
    });
  });

  // ── Bloqueos del repositorio de apartados (determinista) ────────────────────────────────────
  describe('Bloqueos de apartados: quien espera lee lo confirmado', { concurrency: 1 }, () => {
    /** Abre una unidad que toma el apartado y la deja esperando hasta `soltar()`. */
    async function retenerApartado(c, folio, alTenerlo) {
      let soltar;
      const puerta = new Promise((r) => (soltar = r));
      let tomado;
      const conBloqueo = new Promise((r) => (tomado = r));
      const unidad = c.unidadDeTrabajo.ejecutar(async (tx) => {
        const actual = await tx.apartados.obtener(folio);
        tomado();
        await puerta;
        await alTenerlo(tx, actual);
      });
      await conBloqueo;
      return { soltar, unidad };
    }

    test('obtener dentro de una unidad espera el bloqueo y ve el historial que confirmó la otra (no lo pisa)', async () => {
      const { a, b } = await dosInstancias();
      const { apartado } = await pedir_(a);
      const entrada = { fecha: new Date().toISOString(), usuario: 'admin', accion: 'Entrada de la primera transacción' };
      const r1 = await retenerApartado(a, apartado.folio, (tx, actual) => tx.apartados.actualizar(apartado.folio, { estado: 'Confirmada', historial: [...actual.historial, entrada] }));
      let leyoAntes = false;
      const segunda = b.unidadDeTrabajo.ejecutar(async (tx) => {
        const visto = await tx.apartados.obtener(apartado.folio);
        leyoAntes = true;
        await tx.apartados.actualizar(apartado.folio, { historial: [...visto.historial, { ...entrada, accion: 'Entrada de la segunda' }] });
        return visto;
      });
      await esperar(200);
      assert.equal(leyoAntes, false, 'la segunda unidad debe esperar el bloqueo');
      r1.soltar();
      await r1.unidad;
      const visto = await segunda;
      assert.equal(visto.estado, 'Confirmada');
      assert.deepEqual(visto.historial.map((h) => h.accion), ['Registró la solicitud', 'Entrada de la primera transacción']);
      assert.deepEqual((await a.repos.apartados.obtener(apartado.folio)).historial.map((h) => h.accion), [
        'Registró la solicitud',
        'Entrada de la primera transacción',
        'Entrada de la segunda',
      ]);
    });

    test('listar dentro de una unidad bloquea y reevalúa el filtro: un apartado que otra unidad canceló ya no sale como vivo', async () => {
      const { a, b } = await dosInstancias();
      const { apartado } = await pedir_(a);
      const r1 = await retenerApartado(a, apartado.folio, (tx) => tx.apartados.actualizar(apartado.folio, { estado: 'Cancelado' }));
      const vivos = b.unidadDeTrabajo.ejecutar((tx) => tx.apartados.listar({ estados: ['Registrada', 'WhatsApp abierto', 'Confirmada', 'Apartado'] }));
      await esperar(200);
      r1.soltar();
      await r1.unidad;
      assert.deepEqual(await vivos, []);
      // Fuera de una unidad no bloquea ni espera.
      assert.equal((await b.repos.apartados.listar({})).length, 1);
    });

    const pedir_ = async (c) => ap.solicitarApartado(c, await contextoDe(c, 'cliente1'), { sku: 'DD-1110', sucursalId: HER_VAZ, talla: 30, pares: 1 });
  });

  // ── Traspasos ───────────────────────────────────────────────────────────────────────────────
  describe('Traspasos bajo concurrencia', { concurrency: 1 }, () => {
    const enviar = async (c) =>
      (await tr.enviarTraspaso(c, await contextoDe(c, 'admin'), { origen: DON_DAVID, destino: HER_VAZ, sku: 'DD-1045', talla: 25, pares: 1 })).traspaso;
    const total = async (c) => {
      const filas = await c.repos.existencias.listar({ sku: 'DD-1045' });
      const enTransito = (await c.repos.traspasos.listar({ estado: 'En tránsito' })).filter((t) => t.sku === 'DD-1045');
      return filas.reduce((s, f) => s + f.pares, 0) + enTransito.reduce((s, t) => s + t.pares, 0);
    };

    test('dos recepciones simultáneas del mismo traspaso: una 200 y otra 409 "Este traspaso ya fue recibido."; suma una vez', async () => {
      const { a, b } = await dosInstancias();
      const t = await enviar(a);
      const destinoAntes = await pares(a, 'DD-1045', HER_VAZ, 25);
      const r = await Promise.allSettled([
        tr.recibirTraspaso(a, await contextoDe(a, 'admin'), t.folio),
        tr.recibirTraspaso(b, await contextoDe(b, 'vendedor', HER_VAZ), t.folio),
      ]);
      assert.equal(logros(r).length, 1);
      assert.equal(rechazos(r)[0].tipo, 'conflicto');
      assert.equal(rechazos(r)[0].message, 'Este traspaso ya fue recibido.');
      assert.equal(await pares(a, 'DD-1045', HER_VAZ, 25), destinoAntes + 1);
      assert.equal((await movimientos(a)).filter((m) => m.motivo.startsWith(`Recepción ${t.folio}`)).length, 1);
    });

    test('recepción y cancelación simultáneas: gana una sola; los pares totales no cambian', async () => {
      const { a, b } = await dosInstancias();
      const antes = await total(a);
      for (let i = 0; i < 4; i++) {
        const t = await enviar(a);
        const r = await Promise.allSettled([
          tr.recibirTraspaso(a, await contextoDe(a, 'admin'), t.folio),
          tr.cancelarTraspaso(b, await contextoDe(b, 'admin'), t.folio),
        ]);
        assert.equal(logros(r).length, 1);
        assert.match(rechazos(r)[0].message, /^Este traspaso ya fue (recibido|cancelado)\.$/);
        const final = await a.repos.traspasos.obtener(t.folio);
        assert.ok((final.recepcion === null) !== (final.cancelacion === null), 'una sola firma final');
      }
      assert.equal(await total(a), antes);
    });

    test('el repositorio rechaza un segundo cambio a estado final aunque el caso de uso no leyera con bloqueo', async () => {
      const { a } = await dosInstancias();
      const t = await enviar(a);
      const firma = { usuario: 'admin', nombre: 'Administrador', sucursalBase: 'Todas', fecha: new Date().toISOString() };
      await a.repos.traspasos.actualizar(t.folio, { estado: 'Recibido', recepcion: firma });
      await assert.rejects(a.repos.traspasos.actualizar(t.folio, { estado: 'Cancelado', cancelacion: firma }), (e) => e.tipo === 'conflicto' && e.message === 'Este traspaso ya fue recibido.');
      await assert.rejects(a.repos.traspasos.actualizar(t.folio, { estado: 'Recibido', recepcion: { ...firma, usuario: 'otro' } }), (e) => e.tipo === 'conflicto');
      const final = await a.repos.traspasos.obtener(t.folio);
      assert.equal(final.recepcion.usuario, 'admin');
      assert.equal(final.cancelacion, null);
      await assert.rejects(a.repos.traspasos.actualizar('T-999999', { estado: 'Recibido' }), (e) => e.tipo === 'no_encontrado');
    });
  });

  // ── Movimientos ─────────────────────────────────────────────────────────────────────────────
  describe('Movimientos', { concurrency: 1 }, () => {
    test('solo inserción también en la base; página fuera de rango conserva el total; filtros imposibles → vacío', async () => {
      const { a, infraA } = await dosInstancias();
      const ctx = await contextoDe(a, 'admin');
      await pdv.registrarVenta(a, ctx, { sucursalId: DON_DAVID, formaPago: 'Efectivo', partidas: [{ sku: 'DD-1110', talla: 27, pares: 1 }], idOperacion: randomUUID() });
      await assert.rejects(infraA.pool.query(`UPDATE movimientos SET motivo = 'x'`), /solo inserción/);
      await assert.rejects(infraA.pool.query('DELETE FROM movimientos'), /solo inserción/);
      assert.deepEqual(await a.repos.movimientos.listar({ limite: 50, desplazamiento: 50 }), { elementos: [], total: 1 });
      assert.deepEqual(await a.repos.movimientos.listar({ sucursalId: 'abc' }), { elementos: [], total: 0 });
      assert.deepEqual(await a.repos.movimientos.listar({ tipo: 'Robo' }), { elementos: [], total: 0 });
      assert.equal((await a.repos.movimientos.listar({ sucursalId: String(DON_DAVID), tipo: 'Venta' })).total, 1);
      assert.equal('actualizar' in a.repos.movimientos || 'eliminar' in a.repos.movimientos, false);
    });
  });

  // ── Tarea de vencimientos ───────────────────────────────────────────────────────────────────
  describe('Tarea de vencimientos (reloj del contenedor adelantado)', { concurrency: 1 }, () => {
    /** Dos apartados confirmados de cliente1 (dos incumplimientos → bloqueo, 6.7). */
    async function dosConfirmados(c) {
      const cliente = await contextoDe(c, 'cliente1');
      const admin = await contextoDe(c, 'admin');
      const folios = [];
      for (const datos of [{ sku: 'DD-1110', sucursalId: HER_VAZ, talla: 30 }, { sku: 'DD-1045', sucursalId: DON_DAVID, talla: 25 }]) {
        const { apartado } = await ap.solicitarApartado(c, cliente, { ...datos, pares: 1 });
        await ap.confirmarApartado(c, admin, { folio: apartado.folio });
        folios.push(apartado.folio);
      }
      return folios;
    }

    test('dos instancias a la vez: solo una corre (pg_try_advisory_lock); vence 2, bloquea al cliente y lo registra; repetir no hace nada', async () => {
      const { a, b, reloj, infraA, infraB } = await dosInstancias();
      const folios = await dosConfirmados(a);
      reloj.avanzar(31 * DIA); // el reloj de los contenedores, no el del sistema
      const lineas = [];
      const registro = { log: (t) => lineas.push(t) };
      const tareaA = crearTareaVencimientos({ pool: infraA.pool, registro });
      const tareaB = crearTareaVencimientos({ pool: infraB.pool, registro });
      // La revisión tarda: las dos instancias coinciden de verdad mientras una tiene el bloqueo.
      const lenta = (c) => async () => {
        await esperar(300);
        return ap.revisarVencimientos(c);
      };
      const [ra, rb] = await Promise.all([tareaA(lenta(a)), tareaB(lenta(b))]);
      assert.deepEqual([ra.ejecutada, rb.ejecutada].sort(), [false, true]);
      const corrio = ra.ejecutada ? ra : rb;
      assert.deepEqual([...corrio.vencidos].sort(), folios);
      assert.equal(new Set(corrio.bloqueados.map(String)).size, 1);
      const cliente = await a.repos.clientes.obtener(4);
      assert.equal(cliente.bloqueado, true);
      assert.ok(lineas.some((t) => t === `[vencimientos] 2 apartado(s) vencido(s) (${corrio.vencidos.join(', ')}), 1 cliente(s) bloqueado(s).`), lineas.join('\n'));
      assert.ok(lineas.some((t) => t.includes('otra instancia')), lineas.join('\n'));

      // Idempotente: la siguiente vuelta (otra hora) no vence ni bloquea nada más.
      const otra = await tareaB(() => ap.revisarVencimientos(b));
      assert.deepEqual([otra.ejecutada, otra.vencidos, otra.bloqueados], [true, [], []]);
      assert.equal((await a.repos.clientes.obtener(4)).incumplimientos.length, 2);
      // El bloqueo consultivo quedó libre (nadie lo retiene).
      const { rows } = await infraA.pool.query('SELECT count(*) AS n FROM pg_locks WHERE locktype = $1 AND objid = $2', ['advisory', CLAVE_BLOQUEO_VENCIMIENTOS]);
      assert.equal(rows[0].n, 0);
    });

    test('si la revisión falla, el bloqueo se suelta y la siguiente vuelta corre', async () => {
      const { infraA } = await dosInstancias();
      const tarea = crearTareaVencimientos({ pool: infraA.pool, registro: { log() {} } });
      await assert.rejects(tarea(async () => { throw new Error('falla de prueba'); }), /falla de prueba/);
      const r = await tarea(async () => ({ vencidos: [], incumplimientos: [], bloqueados: [] }));
      assert.equal(r.ejecutada, true);
    });

    test('la tarea programada del módulo de apartados usa contenedor.tareas.vencimientos (al iniciar y cada hora)', async () => {
      const { a, reloj } = await dosInstancias();
      const folios = await dosConfirmados(a);
      reloj.avanzar(31 * DIA);
      const [tarea] = tareasApartados;
      assert.equal(tarea.alIniciar, true);
      assert.equal(tarea.cadaMs, 60 * 60 * 1000);
      const r = await tarea.ejecutar({ contenedor: a });
      assert.equal(r.ejecutada, true);
      assert.deepEqual([...r.vencidos].sort(), folios);
      assert.equal((await tarea.ejecutar({ contenedor: a })).vencidos.length, 0);
    });
  });
}
