// Sincronización (§12, escenario 19) contra PostgreSQL real (dueño: backend/08).
//
//   node --experimental-test-module-mocks --import dotenv/config --test --test-concurrency=1 pruebas/postgres/sincronizacion.test.js
//
// 1. Las suites del frontend (13) para POST /sincronizacion y `aplicarOperaciones`, SIN CAMBIOS, en modo PostgreSQL
//    (`mock.module` cambia el contenedor de _infra.js por el de apoyo-operaciones.js, igual que operaciones-api.test.js).
// 2. Pruebas de backend/08 por API: lote de 3 ventas + 2 acciones de apartado, reenvío, peticiones simultáneas
//    (también en DOS instancias, cada una con su pool), conflicto del último par, usuario distinto, límites
//    (50 operaciones, 200 KB → 413) y limpieza de registros antiguos con la segunda barrera.
// Se comprueban invariantes con SQL directo (conteos de ventas, partidas, movimientos, anticipos y operaciones).
// Sin DATABASE_URL_PRUEBAS se omite.
import { after, describe, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const url = process.env.DATABASE_URL_PRUEBAS;
const EL_INGE = 2;

if (!url) {
  test.skip('Sincronización · postgres (falta DATABASE_URL_PRUEBAS)');
} else if (typeof mock.module !== 'function') {
  test.skip('Sincronización · postgres (ejecuta con --experimental-test-module-mocks)');
} else {
  const apoyo = await import('./apoyo-operaciones.js');
  const { cerrarInfraDePrueba } = await import('./infra-de-prueba.js');
  const pg = (await import('pg')).default;

  mock.module(new URL('../unitarias/autenticacion/_infra.js', import.meta.url).href, {
    exports: {
      CONTRASENA: apoyo.CONTRASENA,
      ENTORNO_PRUEBA: apoyo.ENTORNO_PRUEBA,
      crearReloj: apoyo.crearReloj,
      crearContenedorDePrueba: apoyo.crearContenedorOperaciones,
      estadoDePrueba: () => {
        throw new Error('estadoDePrueba no aplica en modo PostgreSQL');
      },
      cifrador: null,
    },
  });

  const request = (await import('supertest')).default;
  const { crearAppDePrueba, entrar } = await import('../api/sincronizacion/_app.js');
  const { crearRepositorioOperaciones } = await import('../../src/infraestructura/postgres/repositorios/operaciones.js');
  const { crearTareaLimpiezaOperaciones, CLAVE_BLOQUEO_LIMPIEZA } = await import('../../src/infraestructura/tareas/limpieza-operaciones.js');
  const { MAXIMO_BYTES_LOTE } = await import('../../src/presentacion/modulos/sincronizacion/api.js');
  const tareasSincronizacion = (await import('../../src/presentacion/modulos/sincronizacion/tareas.js')).default;

  const sql = new pg.Pool({ connectionString: url, max: 4 });
  const limpiezas = [];
  after(async () => {
    limpiezas.forEach((f) => f());
    await sql.end();
    await apoyo.cerrarContenedoresOperaciones();
    await cerrarInfraDePrueba();
  });

  // ── Ayudas ──────────────────────────────────────────────────────────────────────────────────
  const silencio = { log() {}, info() {}, warn() {}, error() {} };
  const uno = async (texto, valores = []) => (await sql.query(texto, valores)).rows[0];
  const conteos = async () =>
    uno(`SELECT (SELECT count(*)::int FROM ventas) AS ventas, (SELECT count(*)::int FROM partidas_venta) AS partidas,
                (SELECT count(*)::int FROM movimientos) AS movimientos, (SELECT count(*)::int FROM anticipos) AS anticipos,
                (SELECT count(*)::int FROM operaciones) AS operaciones, (SELECT ultimo FROM folios WHERE tipo = 'V') AS folio_v,
                (SELECT coalesce(sum(pares), 0)::int FROM existencias) AS pares`);
  const pares = async (sku, suc, talla) => (await uno('SELECT pares FROM existencias WHERE sku = $1 AND sucursal_id = $2 AND talla = $3', [sku, suc, talla]))?.pares ?? 0;
  const fijar = (sku, suc, talla, n) =>
    sql.query(
      `INSERT INTO existencias (sku, sucursal_id, talla, pares) VALUES ($1, $2, $3, $4)
       ON CONFLICT (sku, sucursal_id, talla) DO UPDATE SET pares = EXCLUDED.pares`,
      [sku, suc, talla, n],
    );

  async function app(opciones) {
    const ctx = await crearAppDePrueba(opciones);
    limpiezas.push(ctx.limpiar);
    return ctx;
  }
  async function conSesion(laApp, usuario) {
    const agente = request.agent(laApp);
    const r = await entrar(agente, usuario);
    assert.equal(r.status, 303, `inicio de sesión de ${usuario}`);
    return agente;
  }
  const sincronizar = (agente, operaciones) => agente.post('/api/v1/sincronizacion').send({ operaciones });

  const opVenta = (partidas = [{ sku: 'DD-1110', talla: 27, pares: 1 }], extra = {}) => {
    const idOperacion = randomUUID();
    return {
      idOperacion,
      tipo: 'venta',
      usuario: 'vendedor',
      sucursalId: EL_INGE,
      creadaEn: new Date().toISOString(),
      datos: { sucursalId: EL_INGE, formaPago: 'Efectivo', partidas, idOperacion },
      ...extra,
    };
  };
  const opApartado = (tipo, folio, datos = {}) => ({
    idOperacion: randomUUID(),
    tipo,
    usuario: 'vendedor',
    sucursalId: EL_INGE,
    creadaEn: new Date().toISOString(),
    folio,
    datos: { folio, ...datos },
  });

  /** App con la base reiniciada, existencias controladas y un apartado "Registrada" del cliente en El Inge. */
  async function prepararLote() {
    const ctx = await app();
    await fijar('DD-1110', EL_INGE, 27, 10);
    await fijar('DD-1110', EL_INGE, 28, 10);
    await fijar('DD-1110', EL_INGE, 30, 5);
    const cliente = await conSesion(ctx.app, 'cliente1');
    const ap = await cliente.post('/api/v1/apartados').send({ sku: 'DD-1110', sucursalId: EL_INGE, talla: 30, pares: 1 });
    assert.equal(ap.status, 201, JSON.stringify(ap.body));
    const apartado = ap.body.apartado;
    const lote = [
      opVenta([{ sku: 'DD-1110', talla: 27, pares: 1 }]),
      opVenta([{ sku: 'DD-1110', talla: 28, pares: 2 }]),
      opApartado('confirmacion', apartado.folio),
      opVenta([{ sku: 'DD-1110', talla: 27, pares: 1 }, { sku: 'DD-1110', talla: 28, pares: 1 }]),
      opApartado('anticipo', apartado.folio, { monto: apartado.anticipoSugerido, formaPago: 'Efectivo' }),
    ];
    return { ...ctx, apartado, lote };
  }

  // ── 1. Suites del frontend sin cambios ───────────────────────────────────────────────────────
  describe('Suites de sincronización del frontend · postgres', { concurrency: 1 }, async () => {
    await import('../api/sincronizacion/sincronizacion.test.js');
    await import('../unitarias/sincronizacion/aplicar-operaciones.test.js');
  });

  // ── 2. backend/08 ────────────────────────────────────────────────────────────────────────────
  describe('Sincronización · backend/08 · postgres', { concurrency: 1 }, () => {
    test('lote de 3 ventas y 2 acciones de apartado → todas aplicadas, en orden, con folios definitivos', async () => {
      const { app: laApp, apartado, lote } = await prepararLote();
      const vendedor = await conSesion(laApp, 'vendedor');
      const antes = await conteos();

      const r = await sincronizar(vendedor, lote);
      assert.equal(r.status, 200);
      assert.deepEqual(r.body.map((x) => x.resultado), ['aplicada', 'aplicada', 'aplicada', 'aplicada', 'aplicada']);
      assert.deepEqual(r.body.map((x) => x.idOperacion), lote.map((o) => o.idOperacion));
      const foliosV = [r.body[0], r.body[1], r.body[3]].map((x) => x.folio);
      foliosV.forEach((f) => assert.match(f, /^V-\d{6}$/));
      const numeros = foliosV.map((f) => Number(f.slice(2)));
      assert.deepEqual(numeros, [numeros[0], numeros[0] + 1, numeros[0] + 2], 'folios consecutivos en el orden del lote');
      assert.equal(r.body[2].folio, apartado.folio);
      assert.equal(r.body[4].folio, apartado.folio);

      const despues = await conteos();
      assert.equal(despues.ventas - antes.ventas, 3);
      assert.equal(despues.anticipos - antes.anticipos, 1);
      assert.equal(despues.operaciones - antes.operaciones, 5);
      assert.equal(await pares('DD-1110', EL_INGE, 27), 8);
      assert.equal(await pares('DD-1110', EL_INGE, 28), 7);
      const estado = await uno('SELECT estado FROM apartados WHERE folio = $1', [apartado.folio]);
      assert.equal(estado.estado, 'Apartado');
      const guardadas = (await sql.query('SELECT resultado FROM operaciones WHERE id_operacion = ANY($1::uuid[])', [lote.map((o) => o.idOperacion)])).rows;
      assert.ok(guardadas.every((g) => g.resultado === 'aplicada'));
    });

    test('mismo lote reenviado (2 veces, y con ids en MAYÚSCULAS) → mismas respuestas y ningún duplicado', async () => {
      const { app: laApp, lote } = await prepararLote();
      const vendedor = await conSesion(laApp, 'vendedor');
      const primera = await sincronizar(vendedor, lote);
      const tras = await conteos();
      const segunda = await sincronizar(vendedor, lote);
      const tercera = await sincronizar(vendedor, lote);
      assert.deepEqual(segunda.body, primera.body);
      assert.deepEqual(tercera.body, primera.body);
      const mayus = lote.map((o) => ({ ...o, idOperacion: o.idOperacion.toUpperCase(), datos: { ...o.datos, idOperacion: o.idOperacion.toUpperCase() } }));
      const cuarta = await sincronizar(vendedor, mayus);
      assert.deepEqual(cuarta.body.map((x) => [x.resultado, x.folio]), primera.body.map((x) => [x.resultado, x.folio]));
      assert.deepEqual(await conteos(), tras, 'ventas, partidas, movimientos, anticipos, operaciones, folio V y existencias iguales');
    });

    test('dos peticiones simultáneas con el mismo lote NUEVO (misma instancia) → una aplica, la otra devuelve lo guardado', async () => {
      const { app: laApp, lote } = await prepararLote();
      const vendedor = await conSesion(laApp, 'vendedor');
      const antes = await conteos();
      const [p1, p2] = await Promise.all([sincronizar(vendedor, lote), sincronizar(vendedor, lote)]);
      assert.equal(p1.status, 200);
      assert.deepEqual(p2.body, p1.body);
      assert.ok(p1.body.every((x) => x.resultado === 'aplicada'), JSON.stringify(p1.body));
      const despues = await conteos();
      assert.equal(despues.ventas - antes.ventas, 3);
      assert.equal(despues.anticipos - antes.anticipos, 1);
      assert.equal(despues.operaciones - antes.operaciones, 5);
      assert.equal(despues.folio_v - antes.folio_v, 3, 'sin folios consumidos de más');
      assert.equal(await pares('DD-1110', EL_INGE, 27), 8);
    });

    test('dos SERVIDORES (dos pools) con 4 envíos simultáneos de las mismas ventas nuevas, 5 rondas → cada venta una sola vez', async () => {
      const a = await app();
      const b = await app({ reiniciar: false });
      await fijar('DD-1110', EL_INGE, 27, 50);
      const [va, vb] = [await conSesion(a.app, 'vendedor'), await conSesion(b.app, 'vendedor')];
      for (let ronda = 0; ronda < 5; ronda += 1) {
        const antes = await conteos();
        const lote = [opVenta(), opVenta()];
        const r = await Promise.all([sincronizar(va, lote), sincronizar(vb, lote), sincronizar(va, lote), sincronizar(vb, lote)]);
        r.forEach((x) => assert.equal(x.status, 200));
        r.slice(1).forEach((x) => assert.deepEqual(x.body, r[0].body, `ronda ${ronda}: misma respuesta en las 4`));
        assert.ok(r[0].body.every((x) => x.resultado === 'aplicada'), JSON.stringify(r[0].body));
        const despues = await conteos();
        assert.equal(despues.ventas - antes.ventas, 2, `ronda ${ronda}`);
        assert.equal(despues.operaciones - antes.operaciones, 2, `ronda ${ronda}`);
        assert.equal(antes.pares - despues.pares, 2, `ronda ${ronda}`);
      }
    });

    test('la misma venta por POST /ventas y por /sincronizacion al mismo tiempo → una sola venta con el mismo folio', async () => {
      const a = await app();
      const b = await app({ reiniciar: false });
      await fijar('DD-1110', EL_INGE, 27, 5);
      const [va, vb] = [await conSesion(a.app, 'vendedor'), await conSesion(b.app, 'vendedor')];
      const op = opVenta();
      const antes = await conteos();
      const [ruta, cola] = await Promise.all([va.post('/api/v1/ventas').send(op.datos), sincronizar(vb, [op])]);
      assert.ok([200, 201].includes(ruta.status), JSON.stringify(ruta.body));
      assert.equal(cola.body[0].resultado, 'aplicada');
      assert.equal(cola.body[0].folio, ruta.body.venta.folio);
      assert.equal((await conteos()).ventas - antes.ventas, 1);
      assert.equal(await pares('DD-1110', EL_INGE, 27), 4);
    });

    test('venta del último par que otra caja ya vendió → rechazada M-VE-02; las demás aplicadas; el reenvío da el mismo rechazo', async () => {
      const a = await app();
      const b = await app({ reiniciar: false });
      await fijar('DD-1110', EL_INGE, 27, 1);
      await fijar('DD-1110', EL_INGE, 28, 5);
      const [otraCaja, vendedor] = [await conSesion(b.app, 'vendedor'), await conSesion(a.app, 'vendedor')];
      const vendida = await otraCaja.post('/api/v1/ventas').send({ ...opVenta().datos });
      assert.equal(vendida.status, 201);

      const lote = [opVenta([{ sku: 'DD-1110', talla: 28, pares: 1 }]), opVenta(), opVenta([{ sku: 'DD-1110', talla: 28, pares: 1 }])];
      const antes = await conteos();
      const r = await sincronizar(vendedor, lote);
      assert.deepEqual(r.body.map((x) => x.resultado), ['aplicada', 'rechazada', 'aplicada']);
      assert.equal(r.body[1].error.tipo, 'conflicto');
      assert.match(r.body[1].error.mensaje, /Ya no hay existencia suficiente de .+ talla 27\./);
      assert.equal(r.body[1].folio, undefined);
      assert.equal(Number(r.body[2].folio.slice(2)) - Number(r.body[0].folio.slice(2)), 1, 'el rechazo no consumió folio');
      assert.equal(await pares('DD-1110', EL_INGE, 27), 0);
      const guardada = await uno('SELECT resultado, detalle FROM operaciones WHERE id_operacion = $1', [lote[1].idOperacion]);
      assert.equal(guardada.resultado, 'rechazada');

      await fijar('DD-1110', EL_INGE, 27, 3); // llegó mercancía: el MISMO id sigue rechazado (idempotente)
      const reenvio = await sincronizar(vendedor, lote);
      assert.deepEqual(reenvio.body, r.body);
      assert.equal((await conteos()).ventas - antes.ventas, 2);
      assert.equal(await pares('DD-1110', EL_INGE, 27), 3);
    });

    test('carrera por el último par: /sincronizacion contra POST /ventas en otra instancia → exactamente una gana, nada negativo', async () => {
      const a = await app();
      const b = await app({ reiniciar: false });
      for (let ronda = 0; ronda < 5; ronda += 1) {
        await fijar('DD-1110', EL_INGE, 27, 1);
        const [va, vb] = [await conSesion(a.app, 'vendedor'), await conSesion(b.app, 'vendedor')];
        const antes = await conteos();
        const op = opVenta();
        const [cola, ruta] = await Promise.all([sincronizar(va, [op]), vb.post('/api/v1/ventas').send(opVenta().datos)]);
        const ganadas = (cola.body[0].resultado === 'aplicada' ? 1 : 0) + (ruta.status === 201 ? 1 : 0);
        assert.equal(ganadas, 1, `ronda ${ronda}: ${JSON.stringify(cola.body)} / ${ruta.status}`);
        if (cola.body[0].resultado === 'rechazada') assert.equal(cola.body[0].error.tipo, 'conflicto');
        else assert.equal(ruta.status, 409);
        assert.equal((await conteos()).ventas - antes.ventas, 1);
        assert.equal(await pares('DD-1110', EL_INGE, 27), 0);
      }
    });

    test('dos envíos simultáneos de la misma operación sin existencia → mismo rechazo y un solo registro "rechazada"', async () => {
      const a = await app();
      const b = await app({ reiniciar: false });
      await fijar('DD-1110', EL_INGE, 27, 0);
      const [va, vb] = [await conSesion(a.app, 'vendedor'), await conSesion(b.app, 'vendedor')];
      const op = opVenta();
      const [r1, r2] = await Promise.all([sincronizar(va, [op]), sincronizar(vb, [op])]);
      assert.equal(r1.body[0].resultado, 'rechazada');
      assert.deepEqual(r2.body, r1.body);
      const filas = (await sql.query('SELECT resultado FROM operaciones WHERE id_operacion = $1', [op.idOperacion])).rows;
      assert.deepEqual(filas, [{ resultado: 'rechazada' }]);
    });

    test('operación con un usuario distinto al de la sesión → rechazada sin_permiso, no se aplica ni se guarda', async () => {
      const ctx = await app();
      await fijar('DD-1110', EL_INGE, 27, 5);
      const admin = await conSesion(ctx.app, 'admin');
      const ajena = opVenta(); // usuario: 'vendedor'
      const antes = await conteos();
      const r = await sincronizar(admin, [ajena, { ...opVenta(), usuario: 'admin' }]);
      assert.equal(r.body[0].resultado, 'rechazada');
      assert.equal(r.body[0].error.tipo, 'sin_permiso');
      assert.equal(r.body[1].resultado, 'aplicada', 'el rechazo no detiene el lote');
      assert.equal(await uno('SELECT 1 AS hay FROM operaciones WHERE id_operacion = $1', [ajena.idOperacion]), undefined);
      assert.equal((await conteos()).ventas - antes.ventas, 1);
      // Su dueño la sincroniza después sin problema; y otro usuario ya no puede reutilizar el id.
      const vendedor = await conSesion(ctx.app, 'vendedor');
      assert.equal((await sincronizar(vendedor, [ajena])).body[0].resultado, 'aplicada');
      const robada = await sincronizar(admin, [{ ...ajena, usuario: 'admin' }]);
      assert.equal(robada.body[0].error.tipo, 'sin_permiso');
      assert.equal(robada.body[0].folio, undefined);
    });

    test('límites: 51 operaciones → 400; más de 200 KB → 413 con mensaje claro; 50 operaciones normales sí pasan', async () => {
      const ctx = await app();
      await fijar('DD-1110', EL_INGE, 27, 60);
      const vendedor = await conSesion(ctx.app, 'vendedor');
      const r51 = await sincronizar(vendedor, Array.from({ length: 51 }, () => opVenta()));
      assert.equal(r51.status, 400);
      assert.ok(r51.body.error.campos.operaciones);

      const pesada = Array.from({ length: 5 }, () => ({ ...opVenta(), relleno: 'x'.repeat(45 * 1024) }));
      const r413 = await sincronizar(vendedor, pesada);
      assert.equal(r413.status, 413);
      assert.equal(r413.body.error.tipo, 'validacion');
      assert.match(r413.body.error.mensaje, /demasiado grande \(máximo 200 KB\)/);
      assert.equal(await pares('DD-1110', EL_INGE, 27), 60, 'nada se aplicó');

      const cincuenta = Array.from({ length: 50 }, () => opVenta());
      assert.ok(Buffer.byteLength(JSON.stringify({ operaciones: cincuenta })) < MAXIMO_BYTES_LOTE);
      const r50 = await sincronizar(vendedor, cincuenta);
      assert.equal(r50.status, 200);
      assert.equal(r50.body.filter((x) => x.resultado === 'aplicada').length, 50);
      assert.equal(await pares('DD-1110', EL_INGE, 27), 10);
    });

    test('limpieza: borra solo registros de más de 90 días; un reenvío posterior no duplica (segunda barrera)', async () => {
      const ctx = await app();
      await fijar('DD-1110', EL_INGE, 27, 5);
      const vendedor = await conSesion(ctx.app, 'vendedor');
      const vieja = opVenta();
      const reciente = opVenta();
      const r = await sincronizar(vendedor, [vieja, reciente]);
      assert.ok(r.body.every((x) => x.resultado === 'aplicada'));
      const { id: usuarioId } = await uno("SELECT id FROM usuarios WHERE usuario = 'vendedor'");
      const repo = crearRepositorioOperaciones(sql);
      const ahora = Date.now();
      const dias = (n) => new Date(ahora - n * 24 * 60 * 60 * 1000).toISOString();
      const extra = [91, 89, 0].map((n) => ({ idOperacion: randomUUID(), tipo: 'confirmacion', usuarioId, recibidaEn: dias(n), resultado: 'rechazada', detalle: { tipo: 'conflicto', mensaje: 'x', campos: {} } }));
      for (const op of extra) await repo.registrar(op);
      await sql.query('UPDATE operaciones SET recibida_en = $2 WHERE id_operacion = $1', [vieja.idOperacion, dias(120)]);

      // Bloqueo entre instancias: si otra la tiene, se omite la vuelta.
      const otra = await sql.connect();
      try {
        await otra.query('SELECT pg_advisory_lock($1::bigint)', [CLAVE_BLOQUEO_LIMPIEZA]);
        const omitida = await crearTareaLimpiezaOperaciones({ pool: sql, registro: silencio })();
        assert.deepEqual(omitida, { ejecutada: false, borradas: 0 });
      } finally {
        await otra.query('SELECT pg_advisory_unlock($1::bigint)', [CLAVE_BLOQUEO_LIMPIEZA]);
        otra.release();
      }
      const vuelta = await crearTareaLimpiezaOperaciones({ pool: sql, registro: silencio })();
      assert.deepEqual(vuelta, { ejecutada: true, borradas: 2 });
      const quedan = (await sql.query('SELECT id_operacion FROM operaciones')).rows.map((f) => f.id_operacion);
      assert.ok(!quedan.includes(vieja.idOperacion) && !quedan.includes(extra[0].idOperacion));
      assert.ok(quedan.includes(reciente.idOperacion) && quedan.includes(extra[1].idOperacion) && quedan.includes(extra[2].idOperacion));

      // La venta vieja se reenvía tarde: ventas.id_operacion la reconoce como aplicada con su folio.
      const antes = await conteos();
      const tarde = await sincronizar(vendedor, [vieja]);
      assert.deepEqual(tarde.body, [r.body[0]]);
      assert.equal((await conteos()).ventas, antes.ventas);
      assert.equal(await pares('DD-1110', EL_INGE, 27), 3);

      // La tarea programada del módulo usa el ejecutor del contenedor.
      assert.deepEqual(tareasSincronizacion.map((t) => [t.nombre, t.alIniciar, t.cadaMs]), [['limpiar-operaciones', true, 86_400_000]]);
      const porModulo = await tareasSincronizacion[0].ejecutar({ contenedor: { tareas: { limpiezaOperaciones: crearTareaLimpiezaOperaciones({ pool: sql, registro: silencio }) } } });
      assert.deepEqual(porModulo, { ejecutada: true, borradas: 0 });
    });

    test('segunda barrera también para entregas y anticipos; limpiarAntiguas valida los días', async () => {
      await app();
      const repo = crearRepositorioOperaciones(sql);
      const { id: usuarioId } = await uno("SELECT id FROM usuarios WHERE usuario = 'vendedor'");
      const idAnticipo = randomUUID();
      const { id } = await uno(
        `INSERT INTO anticipos (apartado_folio, sucursal_id, usuario_id, monto_centavos, forma_pago, fecha, id_operacion)
         VALUES ('AP-999999', $1, $2, 10000, 'Efectivo', now(), $3) RETURNING id`,
        [EL_INGE, usuarioId, idAnticipo],
      );
      const anticipo = await repo.obtener(idAnticipo.toUpperCase());
      assert.equal(anticipo.tipo, 'anticipo');
      assert.equal(anticipo.resultado, 'aplicada');
      assert.deepEqual(anticipo.detalle, { folio: 'AP-999999', anticipoId: id });
      assert.equal(await repo.obtener('no-es-uuid'), null);
      await assert.rejects(repo.limpiarAntiguas(0), RangeError);
    });
  });
}
