// Concurrencia en modo PostgreSQL (backend/10, "Qué revisa" 5). Dos instancias de la app real (dos pools) sobre la
// misma base de pruebas, como dos servidores detrás de un balanceador. Cada caso se repite varias rondas.
//
//   node --import dotenv/config --test --test-concurrency=1 pruebas/carga/concurrencia.test.js
//
// Resultados por caso en pruebas/api-postgres/.resultados/concurrencia.json.
import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { HAY_BASE, SUC, apartar, cerrarTodo, crearAppPg, guardarResultado, pares, q, q1, randomUUID, reiniciar, sesion, venta } from '../api-postgres/_apoyo.js';

const RONDAS = Number(process.env.RONDAS_CONCURRENCIA ?? 5);
const resultados = {};

/** Dos instancias y agentes de varios roles repartidos entre ellas. */
async function dosServidores() {
  const a = await crearAppPg();
  const b = await crearAppPg({ reiniciarBase: false });
  return { a: a.app, b: b.app };
}

async function nuevaRonda(apps) {
  await reiniciar();
  return {
    vendA: await sesion(apps.a, 'vendedor', { sucursal: SUC.HER_VAZ }),
    adminB: await sesion(apps.b, 'admin'),
    encA: await sesion(apps.a, 'encargado', { sucursal: SUC.HER_VAZ }),
    encB: await sesion(apps.b, 'encargado', { sucursal: SUC.HER_VAZ }),
    vendB: await sesion(apps.b, 'vendedor', { sucursal: SUC.HER_VAZ }),
    adminA: await sesion(apps.a, 'admin'),
  };
}

const folioNum = (f) => Number(f.slice(f.lastIndexOf('-') + 1));

if (!HAY_BASE) {
  test.skip('Concurrencia · postgres (falta DATABASE_URL_PRUEBAS)');
} else {
  let apps;
  after(async () => {
    guardarResultado('concurrencia.json', resultados);
    await cerrarTodo();
  });

  describe('Concurrencia · postgres (2 instancias)', { concurrency: 1 }, () => {
    test('preparar dos instancias', async () => {
      apps = await dosServidores();
    });

    test(`último par vendido dos veces a la vez (${RONDAS} rondas) y 10 cajas por 3 pares`, async () => {
      const r = { rondas: RONDAS, ganadoras: [], negativos: 0 };
      for (let i = 0; i < RONDAS; i += 1) {
        const ag = await nuevaRonda(apps);
        // Her-Vaz DD-1110 talla 30 = 3 pares → se dejan en 1.
        await q('UPDATE existencias SET pares = 1 WHERE sku = $1 AND sucursal_id = $2 AND talla = $3', ['DD-1110', SUC.HER_VAZ, 30]);
        const p = { sucursalId: SUC.HER_VAZ, partidas: [{ sku: 'DD-1110', talla: 30, pares: 1 }] };
        const res = await Promise.all([ag.vendA.post('/api/v1/ventas').send(venta(p)), ag.adminB.post('/api/v1/ventas').send(venta(p))]);
        const codigos = res.map((x) => x.status).sort();
        assert.deepEqual(codigos, [201, 409], `ronda ${i}: ${codigos}`);
        r.ganadoras.push(res.filter((x) => x.status === 201).length);
        assert.equal(await pares('DD-1110', SUC.HER_VAZ, 30), 0);
        assert.equal(await q1('SELECT count(*)::int FROM ventas'), 1);
      }
      // 10 peticiones simultáneas (5 por instancia) por 3 pares.
      const ag = await nuevaRonda(apps);
      const p = { sucursalId: SUC.HER_VAZ, partidas: [{ sku: 'DD-1110', talla: 30, pares: 1 }] };
      const agentes = [ag.vendA, ag.adminB, ag.encA, ag.encB, ag.vendB, ag.adminA, ag.vendA, ag.adminB, ag.encA, ag.vendB];
      const res = await Promise.all(agentes.map((x) => x.post('/api/v1/ventas').send(venta(p))));
      const ok = res.filter((x) => x.status === 201).length;
      assert.equal(ok, 3);
      assert.ok(res.filter((x) => x.status !== 201).every((x) => x.status === 409), res.map((x) => x.status).join(','));
      assert.equal(await pares('DD-1110', SUC.HER_VAZ, 30), 0);
      r.negativos = await q1('SELECT count(*)::int FROM existencias WHERE pares < 0');
      assert.equal(r.negativos, 0);
      r.diezPorTres = { aplicadas: ok, rechazadas409: 10 - ok };
      resultados.ultimoPar = r;
    });

    test('folios sin huecos ni repetidos: 20 ventas en paralelo (y 20 con 5 rechazadas)', async () => {
      const ag = await nuevaRonda(apps);
      const cajas = [ag.vendA, ag.adminB, ag.encA, ag.encB, ag.vendB];
      // Her-Vaz tiene DD-1110 talla 28 (8), DD-1201 25 (5), DD-1202 26 (7): 20 ventas de 1 par repartidas.
      const productos = [['DD-1110', 28], ['DD-1201', 25], ['DD-1202', 26], ['DD-1202', 27]];
      const peticiones = Array.from({ length: 20 }, (_, i) => {
        const [sku, talla] = productos[i % productos.length];
        return cajas[i % cajas.length].post('/api/v1/ventas').send(venta({ sucursalId: SUC.HER_VAZ, partidas: [{ sku, talla, pares: 1 }] }));
      });
      const res = await Promise.all(peticiones);
      assert.ok(res.every((x) => x.status === 201), res.map((x) => `${x.status}`).join(','));
      const folios = res.map((x) => folioNum(x.body.venta.folio)).sort((a, b) => a - b);
      assert.deepEqual(folios, Array.from({ length: 20 }, (_, i) => i + 1));
      assert.equal(await q1('SELECT count(DISTINCT folio)::int FROM ventas'), 20);

      // Segunda tanda: 20 más, de las cuales 5 piden 99 pares (409): los folios siguen 21…35 sin huecos.
      await q("UPDATE existencias SET pares = 50 WHERE sucursal_id = 3 AND sku IN ('DD-1201', 'DD-1110')");
      const res2 = await Promise.all(
        Array.from({ length: 20 }, (_, i) => {
          const malo = i % 4 === 3;
          const [sku, talla] = malo ? ['DD-1201', 26] : [['DD-1201', 24], ['DD-1201', 23], ['DD-1110', 28]][i % 3];
          return cajas[i % cajas.length].post('/api/v1/ventas').send(venta({ sucursalId: SUC.HER_VAZ, partidas: [{ sku, talla, pares: malo ? 99 : 1 }] }));
        }),
      );
      const ok2 = res2.filter((x) => x.status === 201);
      assert.equal(res2.filter((x) => x.status === 409).length, 5);
      const folios2 = ok2.map((x) => folioNum(x.body.venta.folio)).sort((a, b) => a - b);
      assert.deepEqual(folios2, Array.from({ length: ok2.length }, (_, i) => i + 21));
      const todos = (await q("SELECT folio FROM ventas ORDER BY folio")).map((f) => folioNum(f.folio));
      assert.deepEqual(todos, Array.from({ length: todos.length }, (_, i) => i + 1));
      resultados.folios = { tanda1: '20/20, V-000001…V-000020', tanda2: `${ok2.length} aplicadas, 5 × 409; folios ${folios2[0]}…${folios2.at(-1)}`, huecos: 0, repetidos: 0 };
    });

    test(`anticipo y cancelación del mismo apartado a la vez (${RONDAS} rondas): estado y existencia coherentes`, async () => {
      const r = [];
      for (let i = 0; i < RONDAS; i += 1) {
        const ag = await nuevaRonda(apps);
        const cli = await sesion(apps.a, 'cliente');
        const ap = await apartar(cli, { sucursalId: SUC.HER_VAZ, talla: 28, pares: 2 });
        assert.equal((await ag.vendA.post(`/api/v1/apartados/${ap.folio}/confirmacion`).send({})).status, 200);
        const antes = await pares('DD-1110', SUC.HER_VAZ, 28);
        const [ant, can] = await Promise.all([
          ag.vendA.post(`/api/v1/apartados/${ap.folio}/anticipo`).send({ monto: ap.anticipoSugerido, formaPago: 'Efectivo', idOperacion: randomUUID() }),
          // Rondas impares: la cancelación sale unos milisegundos después, para cubrir también "anticipo primero".
          new Promise((listo) => setTimeout(listo, i % 2 ? 25 : 0)).then(() => ag.encB.post(`/api/v1/apartados/${ap.folio}/cancelacion`).send({})),
        ]);
        const estado = await q1('SELECT estado::text FROM apartados WHERE folio = $1', [ap.folio]);
        const despues = await pares('DD-1110', SUC.HER_VAZ, 28);
        const anticipos = await q1('SELECT count(*)::int FROM anticipos WHERE apartado_folio = $1', [ap.folio]);
        assert.equal(can.status, 200, `la cancelación siempre puede (Confirmada o Apartado): ${can.status}`);
        assert.equal(estado, 'Cancelado');
        assert.equal(despues, antes, 'los pares separados regresan; nunca quedan descontados en un cancelado');
        if (ant.status === 200) {
          assert.equal(anticipos, 1);
          assert.equal(await q1("SELECT count(*)::int FROM movimientos WHERE tipo = 'Entrada' AND motivo = $1", [`Apartado cancelado ${ap.folio}`]), 1);
        } else {
          assert.equal(ant.status, 409, JSON.stringify(ant.body));
          assert.equal(anticipos, 0);
        }
        r.push(ant.status === 200 ? 'anticipo y luego cancelación' : 'cancelación primero; anticipo 409');
      }
      resultados.anticipoCancelacion = r;
    });

    test(`dos recepciones del mismo traspaso a la vez, y recepción contra cancelación (${RONDAS} rondas)`, async () => {
      const r = { doble: [], cruzada: [] };
      for (let i = 0; i < RONDAS; i += 1) {
        const ag = await nuevaRonda(apps);
        const t = await ag.adminA.post('/api/v1/traspasos').send({ origen: SUC.DON_DAVID, destino: SUC.HER_VAZ, sku: 'DD-1110', talla: 28, pares: 2 });
        assert.equal(t.status, 201);
        const folio = t.body.traspaso.folio;
        const antes = await pares('DD-1110', SUC.HER_VAZ, 28);
        const res = await Promise.all([ag.vendA.post(`/api/v1/traspasos/${folio}/recepcion`).send({}), ag.encB.post(`/api/v1/traspasos/${folio}/recepcion`).send({})]);
        assert.deepEqual(res.map((x) => x.status).sort(), [200, 409]);
        assert.equal(await pares('DD-1110', SUC.HER_VAZ, 28), antes + 2, 'suma una sola vez');
        assert.equal(await q1("SELECT count(*)::int FROM movimientos WHERE motivo LIKE $1", [`Recepción ${folio}%`]), 1);
        r.doble.push(res.map((x) => x.status).join('/'));

        // Recepción (Her-Vaz) contra cancelación (admin) del mismo traspaso.
        const t2 = await ag.adminA.post('/api/v1/traspasos').send({ origen: SUC.DON_DAVID, destino: SUC.HER_VAZ, sku: 'DD-1110', talla: 27, pares: 1 });
        const f2 = t2.body.traspaso.folio;
        const origen = await pares('DD-1110', SUC.DON_DAVID, 27);
        const destino = await pares('DD-1110', SUC.HER_VAZ, 27);
        const [rec, can] = await Promise.all([ag.vendB.post(`/api/v1/traspasos/${f2}/recepcion`).send({}), ag.adminB.post(`/api/v1/traspasos/${f2}/cancelacion`).send({})]);
        assert.deepEqual([rec.status, can.status].sort(), [200, 409]);
        const estado = await q1('SELECT estado::text FROM traspasos WHERE folio = $1', [f2]);
        const o2 = await pares('DD-1110', SUC.DON_DAVID, 27);
        const d2 = await pares('DD-1110', SUC.HER_VAZ, 27);
        if (estado === 'Recibido') assert.deepEqual([o2, d2], [origen, destino + 1]);
        else assert.deepEqual([estado, o2, d2], ['Cancelado', origen + 1, destino]);
        r.cruzada.push(estado);
      }
      resultados.traspasos = r;
    });

    test(`lote de sincronización enviado dos veces a la vez a dos instancias (${RONDAS} rondas)`, async () => {
      const r = [];
      for (let i = 0; i < RONDAS; i += 1) {
        const ag = await nuevaRonda(apps);
        const op = (sku, talla, p = 1) => ({
          idOperacion: randomUUID(), tipo: 'venta', creadaEn: new Date().toISOString(), usuario: 'vendedor', sucursalId: SUC.HER_VAZ,
          datos: { sucursalId: SUC.HER_VAZ, formaPago: 'Efectivo', partidas: [{ sku, talla, pares: p }] },
        });
        const lote = { operaciones: [op('DD-1110', 28), op('DD-1201', 25), op('DD-1202', 26, 50), op('DD-1110', 30)] };
        const antes = await pares('DD-1110', SUC.HER_VAZ, 28);
        const [s1, s2, s3] = await Promise.all([
          ag.vendA.post('/api/v1/sincronizacion').send(lote),
          ag.vendB.post('/api/v1/sincronizacion').send(lote),
          ag.vendA.post('/api/v1/sincronizacion').send(lote),
        ]);
        assert.equal(s1.status, 200);
        assert.deepEqual(s2.body, s1.body);
        assert.deepEqual(s3.body, s1.body);
        assert.deepEqual(s1.body.map((x) => x.resultado), ['aplicada', 'aplicada', 'rechazada', 'aplicada']);
        assert.equal(await q1('SELECT count(*)::int FROM ventas'), 3);
        assert.equal(await q1('SELECT count(*)::int FROM operaciones'), 4);
        assert.equal(await pares('DD-1110', SUC.HER_VAZ, 28), antes - 1);
        const folios = s1.body.filter((x) => x.folio).map((x) => folioNum(x.folio));
        assert.deepEqual(folios, [1, 2, 3], 'folios consecutivos en el orden del lote');
        r.push('3 envíos idénticos; 3 ventas, 1 rechazo, 4 registros');
      }
      resultados.sincronizacion = r;
    });
  });
}
