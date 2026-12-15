// Recuperación ante fallas de PostgreSQL (backend/10, "Qué revisa" 9), con el SERVIDOR REAL (`node src/servidor.js`,
// MODO_DATOS=postgres sobre la base de pruebas) en un proceso aparte, como en producción.
//
// 1. Siempre: se corta la conexión de una venta EN CURSO (pg_terminate_backend mientras espera un bloqueo de fila).
// 2. Con RECUPERACION_DOCKER=1: se DETIENE el contenedor de PostgreSQL (`docker stop`) durante una venta y se vuelve a
//    levantar (`docker start`). Detiene la base local de desarrollo unos segundos: por eso es opcional.
//    Contenedor: CONTENEDOR_PG (por omisión zapateria-db-postgres-1, el de docker-compose.db.yml).
//
// En los dos casos se revisa por separado: (a) que no quede NADA a medias en la base y (b) que el MISMO proceso siga
// vivo, responda sin base con el formato de la §11 y se recupere sin reiniciarlo (B-006 mientras esté abierto).
import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { setTimeout as esperar } from 'node:timers/promises';
import pg from 'pg';
import { cerrarInfraDePrueba } from '../postgres/infra-de-prueba.js';
import { HAY_BASE, SUC, URL_PRUEBAS, cerrarTodo, pares, q1, randomUUID, reiniciar, soltarPool } from './_apoyo.js';

const CON_DOCKER = process.env.RECUPERACION_DOCKER === '1';
const CONTENEDOR = process.env.CONTENEDOR_PG || 'zapateria-db-postgres-1';
const SIN_DETALLES = /violates|syntax|relation|ECONNREFUSED|terminat|connection|pg_|at .+\.js:\d+/i;
const PUERTO = Number(process.env.PUERTO_RECUPERACION || 3987);
const BASE = `http://localhost:${PUERTO}`;

/** Arranca `node src/servidor.js` en modo PostgreSQL sobre la base de pruebas. */
async function arrancarServidor() {
  const proceso = spawn(process.execPath, ['src/servidor.js'], {
    env: { ...process.env, MODO_DATOS: 'postgres', DATABASE_URL: URL_PRUEBAS, PUERTO: String(PUERTO), NODE_ENV: 'development', SECRETO_SESION: 'recuperacion-'.padEnd(40, 'z') },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const s = { proceso, salida: '', codigo: undefined };
  proceso.stdout.on('data', (d) => { s.salida += d; });
  proceso.stderr.on('data', (d) => { s.salida += d; });
  proceso.on('exit', (codigo) => { s.codigo = codigo; });
  for (let i = 0; i < 80 && !s.salida.includes(`localhost:${PUERTO}`); i += 1) await esperar(125);
  assert.ok(s.salida.includes(`localhost:${PUERTO}`), `el servidor no arrancó:\n${s.salida}`);
  s.vivo = () => s.codigo === undefined;
  s.detener = () => { if (s.vivo()) proceso.kill(); };
  return s;
}

async function pedir(ruta, { metodo = 'GET', cuerpo, cookie } = {}) {
  try {
    const r = await fetch(`${BASE}${ruta}`, {
      method: metodo,
      headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
      body: cuerpo ? JSON.stringify(cuerpo) : undefined,
    });
    const texto = await r.text();
    let json = null;
    try { json = JSON.parse(texto); } catch { /* HTML o vacío */ }
    return { status: r.status, json, texto };
  } catch (error) {
    return { status: 0, error: error.cause?.code ?? error.message };
  }
}

async function entrar(usuario) {
  const r = await fetch(`${BASE}/api/v1/sesion`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ usuario, contrasena: 'semilla' }) });
  assert.equal(r.status, 200);
  return r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
}

const venta = (extra = {}) => ({ sucursalId: SUC.EL_INGE, formaPago: 'Efectivo', partidas: [{ sku: 'DD-1140', talla: 26, pares: 1 }, { sku: 'DD-1110', talla: 27, pares: 1 }], idOperacion: randomUUID(), ...extra });

async function bloquearFila() {
  const cliente = new pg.Client({ connectionString: URL_PRUEBAS });
  cliente.on('error', () => {});
  await cliente.connect();
  await cliente.query('BEGIN');
  await cliente.query("SELECT pares FROM existencias WHERE sku = 'DD-1110' AND sucursal_id = 2 AND talla = 27 FOR UPDATE");
  return cliente;
}

async function pidEsperando(excepto) {
  for (let i = 0; i < 100; i += 1) {
    const pid = await q1("SELECT pid FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND pid <> $1 AND application_name = 'zapateria-don-david' LIMIT 1", [excepto]);
    if (pid) return pid;
    await esperar(50);
  }
  throw new Error('la venta nunca llegó a esperar el bloqueo');
}

const estadoBase = async () => ({
  ventas: await q1('SELECT count(*)::int FROM ventas'),
  partidas: await q1('SELECT count(*)::int FROM partidas_venta'),
  movimientos: await q1('SELECT count(*)::int FROM movimientos'),
  operaciones: await q1('SELECT count(*)::int FROM operaciones'),
  folioV: await q1("SELECT ultimo FROM folios WHERE tipo = 'V'"),
  dd1140: await pares('DD-1140', SUC.EL_INGE, 26),
  dd1110: await pares('DD-1110', SUC.EL_INGE, 27),
});

async function esperarBase() {
  const t = Date.now();
  for (;;) {
    const c = new pg.Client({ connectionString: URL_PRUEBAS });
    c.on('error', () => {});
    try {
      await c.connect();
      await c.query('SELECT 1');
      await c.end();
      return Date.now() - t;
    } catch {
      await c.end().catch(() => {});
      if (Date.now() - t > 60_000) throw new Error('PostgreSQL no volvió en 60 s');
      await esperar(500);
    }
  }
}

if (!HAY_BASE) {
  test.skip('Recuperación · postgres (falta DATABASE_URL_PRUEBAS)');
} else {
  const servidores = [];
  after(async () => {
    for (const s of servidores) s.detener();
    await cerrarTodo();
  });

  describe('Conexión cortada a mitad de una venta (servidor real)', { concurrency: 1 }, () => {
    const caso = {};
    test('preparar: venta en curso y pg_terminate_backend de su conexión', async () => {
      await reiniciar();
      const srv = await arrancarServidor();
      servidores.push(srv);
      caso.srv = srv;
      caso.cookie = await entrar('vendedor');
      assert.equal((await pedir('/api/v1/ventas', { metodo: 'POST', cookie: caso.cookie, cuerpo: venta() })).status, 201);
      caso.antes = await estadoBase();
      const bloqueo = await bloquearFila();
      caso.datos = venta();
      const enCurso = pedir('/api/v1/ventas', { metodo: 'POST', cookie: caso.cookie, cuerpo: caso.datos });
      await q1('SELECT pg_terminate_backend($1)', [await pidEsperando(bloqueo.processID)]);
      caso.respuesta = await enCurso;
      await bloqueo.query('ROLLBACK');
      await bloqueo.end();
      await esperar(1000);
      caso.despues = await estadoBase();
    });

    test('nada a medias: ni venta, ni partidas, ni movimientos, ni folio, ni existencias descontadas', () => {
      assert.deepEqual(caso.despues, caso.antes);
    });

    test('el mismo proceso sigue vivo, responde 500 sin detalles y acepta el reintento (mismo idOperacion)', { todo: 'B-006' }, async () => {
      assert.ok(caso.srv.vivo(), `el servidor terminó con código ${caso.srv.codigo}:\n${caso.srv.salida.split('\n').slice(-8).join('\n')}`);
      assert.equal(caso.respuesta.status, 500);
      assert.doesNotMatch(JSON.stringify(caso.respuesta.json), SIN_DETALLES);
      const r = await pedir('/api/v1/ventas', { metodo: 'POST', cookie: caso.cookie, cuerpo: caso.datos });
      assert.equal(r.status, 201);
      assert.equal(r.json.venta.folio, 'V-000002');
    });
  });

  describe('PostgreSQL detenido durante una venta y vuelto a levantar (servidor real)', { concurrency: 1, skip: CON_DOCKER ? false : 'opcional: RECUPERACION_DOCKER=1 (detiene el contenedor de PostgreSQL)' }, () => {
    const caso = { tiempos: {} };
    test('preparar: venta en curso, docker stop, comprobaciones sin base, docker start', async () => {
      await reiniciar();
      const srv = await arrancarServidor();
      servidores.push(srv);
      caso.srv = srv;
      caso.cookie = await entrar('vendedor');
      assert.equal((await pedir('/api/v1/ventas', { metodo: 'POST', cookie: caso.cookie, cuerpo: venta() })).status, 201);
      caso.antes = await estadoBase();
      // Las conexiones de la prueba se cierran antes de apagar la base (la de infra-de-prueba no maneja 'error').
      await cerrarInfraDePrueba();
      const bloqueo = await bloquearFila();
      caso.datos = venta();
      const enCurso = pedir('/api/v1/ventas', { metodo: 'POST', cookie: caso.cookie, cuerpo: caso.datos });
      await pidEsperando(bloqueo.processID);
      await soltarPool();
      const t0 = Date.now();
      try {
        execFileSync('docker', ['stop', '-t', '5', CONTENEDOR], { stdio: 'ignore' });
        caso.tiempos.detener = Date.now() - t0;
        caso.respuesta = await enCurso;
        caso.sinBase = {
          vivo: srv.vivo(),
          salud: await pedir('/api/v1/salud'),
          catalogo: await pedir('/api/v1/catalogo/productos'),
          sesion: await pedir('/api/v1/sesion', { cookie: caso.cookie }),
          pagina: await pedir('/catalogo'),
        };
      } finally {
        execFileSync('docker', ['start', CONTENEDOR], { stdio: 'ignore' });
      }
      caso.tiempos.baseLista = await esperarBase();
      const t2 = Date.now();
      for (let i = 0; i < 20; i += 1) {
        caso.salud = await pedir('/api/v1/salud');
        if (caso.salud.status === 200) break;
        await esperar(250);
      }
      caso.tiempos.appRecuperada = Date.now() - t2;
      await bloqueo.end().catch(() => {});
      caso.despues = await estadoBase();
    });

    test('nada a medias tras el apagado', () => {
      assert.deepEqual(caso.despues, caso.antes);
    });

    test('sin base el proceso sigue vivo: salud 503, API 500 sin detalles; al volver la base se recupera sin reiniciar', { todo: 'B-006' }, async () => {
      assert.ok(caso.sinBase.vivo, `el servidor terminó con código ${caso.srv.codigo}:\n${caso.srv.salida.split('\n').slice(-8).join('\n')}`);
      assert.equal(caso.sinBase.salud.status, 503);
      assert.equal(caso.sinBase.salud.json.baseDatos, 'error');
      assert.ok(caso.sinBase.catalogo.status >= 500);
      assert.doesNotMatch(caso.sinBase.catalogo.texto, SIN_DETALLES);
      assert.ok(caso.sinBase.pagina.status >= 500);
      assert.doesNotMatch(caso.sinBase.pagina.texto, /at .+\.js:\d+|ECONNREFUSED/);
      assert.equal(caso.salud.status, 200, 'salud vuelve a 200 sin reiniciar');
      assert.equal((await pedir('/api/v1/sesion', { cookie: caso.cookie })).status, 200, 'la sesión vive en PostgreSQL');
      const r = await pedir('/api/v1/ventas', { metodo: 'POST', cookie: caso.cookie, cuerpo: caso.datos });
      assert.equal(r.status, 201);
      console.log(`[recuperación] tiempos (ms): ${JSON.stringify(caso.tiempos)}`);
    });
  });

  describe('PostgreSQL detenido SIN operaciones en curso y vuelto a levantar (servidor real)', { concurrency: 1, skip: CON_DOCKER ? false : 'opcional: RECUPERACION_DOCKER=1' }, () => {
    test('salud 503 y errores sin detalles mientras no hay base; el mismo proceso se recupera solo', async () => {
      await reiniciar();
      const srv = await arrancarServidor();
      servidores.push(srv);
      const cookie = await entrar('vendedor');
      assert.equal((await pedir('/api/v1/catalogo/productos')).status, 200);
      await cerrarInfraDePrueba();
      await soltarPool();
      const tiempos = {};
      let sinBase;
      try {
        const t0 = Date.now();
        execFileSync('docker', ['stop', '-t', '5', CONTENEDOR], { stdio: 'ignore' });
        tiempos.detener = Date.now() - t0;
        const t1 = Date.now();
        sinBase = {
          salud: await pedir('/api/v1/salud'),
          catalogo: await pedir('/api/v1/catalogo/productos'),
          venta: await pedir('/api/v1/ventas', { metodo: 'POST', cookie, cuerpo: venta() }),
          pagina: await pedir('/catalogo'),
        };
        tiempos.respuestasSinBase = Date.now() - t1;
        sinBase.vivo = srv.vivo();
      } finally {
        execFileSync('docker', ['start', CONTENEDOR], { stdio: 'ignore' });
      }
      tiempos.baseLista = await esperarBase();
      const t2 = Date.now();
      let salud;
      for (let i = 0; i < 20; i += 1) {
        salud = await pedir('/api/v1/salud');
        if (salud.status === 200) break;
        await esperar(250);
      }
      tiempos.appRecuperada = Date.now() - t2;
      console.log(`[recuperación sin operaciones] tiempos (ms): ${JSON.stringify(tiempos)}; códigos sin base: salud ${sinBase.salud.status}, catálogo ${sinBase.catalogo.status}, venta ${sinBase.venta.status}, página ${sinBase.pagina.status}`);
      assert.ok(sinBase.vivo, `el servidor terminó con código ${srv.codigo}:\n${srv.salida.split('\n').slice(-8).join('\n')}`);
      assert.equal(sinBase.salud.status, 503);
      assert.ok(sinBase.catalogo.status >= 500 && sinBase.venta.status >= 500, `${sinBase.catalogo.status} ${sinBase.venta.status}`);
      for (const r of [sinBase.catalogo, sinBase.venta]) assert.doesNotMatch(r.texto, SIN_DETALLES);
      assert.doesNotMatch(sinBase.pagina.texto, /at .+\.js:\d+|ECONNREFUSED/);
      assert.equal(salud.status, 200);
      assert.ok(srv.vivo());
      assert.equal((await pedir('/api/v1/sesion', { cookie })).status, 200, 'la sesión sigue (vive en PostgreSQL)');
      assert.equal((await pedir('/api/v1/ventas', { metodo: 'POST', cookie, cuerpo: venta() })).status, 201);
    });
  });
}
