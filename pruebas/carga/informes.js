// Medición de rendimiento de Informes (K1) con 50 000 ventas (backend/07).
//
//   node --import dotenv/config pruebas/carga/informes.js [--ventas 50000] [--muestras 20] [--planes]
//
// Usa SOLO la base de pruebas (DATABASE_URL_PRUEBAS, mismas protecciones que los contratos: se vacía).
// 1. Reinicia la base con la semilla y las cuentas extra (sucursal 4 "Cerrada" inactiva).
// 2. Genera con SQL: 2 000 modelos más con existencias en las 3 sucursales activas (como la carga de 05), --ventas
//    ventas de mostrador repartidas en 2 años hasta "ahora" (1 a 3 partidas, 4 formas de pago, 3 sucursales; unas
//    ~70 caen hoy), 6 000 anticipos y 3 000 apartados en todos los estados. Luego ANALYZE.
// 3. Mide, en serie y después de 3 de calentamiento:
//    - API (supertest sobre la app real en modo PostgreSQL): GET /api/v1/informes/resumen y
//      /api/v1/informes/reporte?periodo=… como admin y como encargado. Es lo que espera la pantalla.
//    - Caso de uso y cada consulta del puerto por separado (informativo).
// Criterios (definición de backend/07): resumen < 300 ms y reporte de "todo el historial" < 800 ms (p95 de la API).
// Con --planes imprime el EXPLAIN (ANALYZE, BUFFERS) de cada consulta del puerto. Sale con código 1 si no cumple.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { pathToFileURL } from 'node:url';
import request from 'supertest';
import { crearApp } from '../../src/app.js';
import { consultarReporte, consultarResumen } from '../../src/aplicacion/casos-uso/informes/index.js';
import { crearContexto } from '../../src/aplicacion/comun/contexto.js';
import { rangoPeriodo } from '../../src/dominio/reglas-negocio/fechas.js';
import { SQL } from '../../src/infraestructura/postgres/consultas/informes.js';
import { CONTRASENA, cerrarContenedoresOperaciones, crearContenedorOperaciones } from '../postgres/apoyo-operaciones.js';
import { cerrarInfraDePrueba } from '../postgres/infra-de-prueba.js';

const argumento = (nombre, porOmision) => {
  const i = process.argv.indexOf(`--${nombre}`);
  return i === -1 ? porOmision : Number(process.argv[i + 1]);
};
const TOTAL_VENTAS = argumento('ventas', 50000);
const MUESTRAS = argumento('muestras', 20);
const PLANES = process.argv.includes('--planes');
const AHORA = '2026-12-14T21:00:00.000Z'; // 15:00 en Ciudad de México
const LIMITE_RESUMEN = 300;
const LIMITE_REPORTE_TODO = 800;

async function generarCarga(pool, totalVentas) {
  const ahora = new Date(AHORA);
  // Conexión propia sin statement_timeout (el pool de la app corta a los 10 s; la carga tarda más).
  const cliente = await pool.connect();
  try {
    await cliente.query('SET statement_timeout = 0');
    return await insertarCarga(cliente, ahora, totalVentas);
  } finally {
    await cliente.query('RESET statement_timeout').catch(() => {});
    cliente.release();
  }
}

async function insertarCarga(pool, ahora, totalVentas) {
  // 2 000 modelos con existencias (stock crítico realista: ~1 de cada 7 tallas en 0).
  await pool.query(
    `INSERT INTO productos (sku, nombre, marca, categoria, genero, material, precio_centavos, descripcion, tallas)
     SELECT 'CG-' || lpad(i::text, 5, '0'), 'Modelo de carga ' || i,
            (ARRAY['Yukon', 'Hervaz', 'Caterpillar', 'Flexi', 'Rancher'])[1 + i % 5],
            (ARRAY['Casual', 'Trabajo', 'Vaquera', 'Guarache', 'Fútbol'])[1 + i % 5],
            (ARRAY['Caballero', 'Dama', 'Unisex'])[1 + i % 3], 'Piel', 50000 + (i % 100) * 1000, '',
            '{22,23,24,25,26,27,28,29,30}'::smallint[]
       FROM generate_series(1, 2000) AS i`,
  );
  await pool.query(
    `INSERT INTO existencias (sku, sucursal_id, talla, pares)
     SELECT p.sku, s.id, t, CASE WHEN abs(hashtext(p.sku || s.id || t)) % 40 = 0 THEN 1 ELSE abs(hashtext(p.sku || s.id || t)) % 7 END
       FROM productos p CROSS JOIN (SELECT id FROM sucursales WHERE activa) s CROSS JOIN generate_series(22, 30) AS t
      WHERE p.sku LIKE 'CG-%'`,
  );
  // Ventas: la i-ésima, i × (2 años / total) antes de "ahora" (≈ 70 por día).
  await pool.query(
    `INSERT INTO ventas (folio, sucursal_id, usuario_id, forma_pago, origen, total_centavos, fecha)
     SELECT 'V-' || lpad(i::text, 6, '0'), 1 + i % 3, 1,
            (ARRAY['Efectivo', 'Tarjeta de débito', 'Tarjeta de crédito', 'Transferencia']::forma_pago[])[1 + (i / 3) % 4],
            'Mostrador', 0, $1::timestamptz - make_interval(secs => (i - 1) * (730 * 86400.0 / $2))
       FROM generate_series(1, $2::int) AS i`,
    [ahora, totalVentas],
  );
  await pool.query(
    `CREATE TEMP TABLE modelos_carga AS
       SELECT (row_number() OVER (ORDER BY sku) - 1)::int AS n, sku, nombre, precio_centavos FROM productos`,
  );
  await pool.query('ALTER TABLE modelos_carga ADD PRIMARY KEY (n); ANALYZE modelos_carga');
  // Sesgo: la mitad de las partidas son de 40 modelos (hay "más vendidos" claros, como en la tienda).
  await pool.query(
    `INSERT INTO partidas_venta (folio, renglon, sku, nombre, talla, pares, precio_unitario_centavos, subtotal_centavos)
     SELECT v.folio, r, m.sku, m.nombre, 22 + (v.i + r) % 9, 1 + (v.i * r) % 2, m.precio_centavos, m.precio_centavos * (1 + (v.i * r) % 2)
       FROM (SELECT folio, substr(folio, 3)::int AS i FROM ventas) v
       CROSS JOIN LATERAL generate_series(1, 1 + v.i % 3) AS r
       CROSS JOIN LATERAL (SELECT CASE WHEN abs(hashtext(v.folio || 'x' || r)) % 2 = 0 THEN abs(hashtext(v.folio || r)) % 40
                                       ELSE abs(hashtext(v.folio || r)) % (SELECT count(*) FROM modelos_carga) END::int AS k) x
       JOIN modelos_carga m ON m.n = x.k`,
  );
  await pool.query(
    `UPDATE ventas v SET total_centavos = s.t FROM (SELECT folio, sum(subtotal_centavos) AS t FROM partidas_venta GROUP BY folio) s
      WHERE s.folio = v.folio`,
  );
  // Anticipos: 6 000 en 2 años (≈ 8 por día).
  await pool.query(
    `INSERT INTO anticipos (apartado_folio, sucursal_id, usuario_id, monto_centavos, forma_pago, fecha)
     SELECT 'AP-' || lpad(i::text, 6, '0'), 1 + i % 3, 1, 10000 + (i % 50) * 1000,
            (ARRAY['Efectivo', 'Transferencia']::forma_pago[])[1 + i % 2], $1::timestamptz - make_interval(secs => i * (730 * 86400.0 / 6000))
       FROM generate_series(1, 6000) AS i`,
    [ahora],
  );
  // Apartados: 3 000 en todos los estados (los recientes, vivos).
  await pool.query(
    `INSERT INTO apartados (folio, cliente_id, sku, nombre, talla, pares, sucursal_id, total_centavos, anticipo_sugerido_centavos,
                            anticipo_pagado_centavos, estado, fecha_solicitud, fecha_limite)
     SELECT 'AP-' || lpad(i::text, 6, '0'), 4, 'CG-' || lpad((1 + i % 2000)::text, 5, '0'), 'Modelo de carga', 25, 1 + i % 3, 1 + i % 3,
            100000, 15000, CASE WHEN e IN ('Apartado', 'Recogido') THEN 15000 ELSE 0 END, e,
            f, f + interval '720 hours'
       FROM generate_series(1, 3000) AS i
       CROSS JOIN LATERAL (SELECT $1::timestamptz - make_interval(hours => i * 6) AS f) x
       CROSS JOIN LATERAL (SELECT CASE WHEN i <= 100 THEN (ARRAY['Registrada', 'WhatsApp abierto', 'Confirmada', 'Apartado']::estado_apartado[])[1 + i % 4]
                                       ELSE (ARRAY['Recogido', 'Cancelado', 'Vencido']::estado_apartado[])[1 + i % 3] END AS e) y`,
    [ahora],
  );
  await pool.query('DROP TABLE modelos_carga');
  await pool.query('VACUUM ANALYZE');
  const { rows } = await pool.query(
    `SELECT (SELECT count(*) FROM ventas)::int AS ventas, (SELECT count(*) FROM partidas_venta)::int AS partidas,
            (SELECT count(*) FROM anticipos)::int AS anticipos, (SELECT count(*) FROM apartados)::int AS apartados,
            (SELECT count(*) FROM productos)::int AS productos, (SELECT count(*) FROM existencias)::int AS existencias,
            (SELECT count(*) FROM ventas WHERE fecha >= $1)::int AS ventas_hoy`,
    [rangoPeriodo('hoy', ahora).desde],
  );
  return rows[0];
}

const percentil = (valores, p) => {
  const orden = [...valores].sort((a, b) => a - b);
  return orden[Math.min(orden.length - 1, Math.ceil((p / 100) * orden.length) - 1)];
};

/** Mide `fn`; si falla (p. ej. 500 por statement_timeout) devuelve `{ error }` en vez de abortar la medición. */
async function medir(fn, muestras = MUESTRAS) {
  const tiempos = [];
  let ultimo;
  try {
    for (let i = 0; i < Math.min(3, muestras); i += 1) await fn();
    for (let i = 0; i < muestras; i += 1) {
      const inicio = performance.now();
      ultimo = await fn();
      tiempos.push(performance.now() - inicio);
    }
  } catch (error) {
    return { error: error.code === '57014' || /respondió 500/.test(error.message) ? `${error.message} (statement_timeout de 10 s)` : error.message };
  }
  return { ultimo, mediana: percentil(tiempos, 50), p95: percentil(tiempos, 95), maximo: Math.max(...tiempos) };
}

function modulos() {
  const base = new URL('../../src/presentacion/modulos/', import.meta.url);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dd-modulos-carga-informes-'));
  for (const m of ['dev', 'navegacion', 'autenticacion', 'informes']) {
    for (const archivo of ['rutas.js', 'api.js']) {
      const destino = new URL(`${m}/${archivo}`, base);
      if (!fs.existsSync(destino)) continue;
      fs.mkdirSync(path.join(dir, m), { recursive: true });
      fs.writeFileSync(path.join(dir, m, archivo), `export { default } from '${destino.href}';\nexport * from '${destino.href}';\n`);
    }
  }
  return dir;
}

async function sesion(app, usuario) {
  const agente = request.agent(app);
  const r = await agente.post('/api/v1/sesion').send({ usuario, contrasena: CONTRASENA });
  if (r.status !== 200) throw new Error(`No se pudo iniciar sesión como ${usuario} (${r.status}).`);
  return agente;
}

/** Parámetros de cada consulta del puerto para EXPLAIN (mismos que manda el repositorio). */
function consultasDelPuerto(ahora) {
  const hoy = rangoPeriodo('hoy', ahora);
  const p = (r, s = null) => [new Date(r.desde ?? 0), new Date(r.hasta), s];
  return [
    ['totalesVentas (hoy, todas)', SQL.totalesVentas, p(hoy)],
    ['totalesVentas (todo, todas)', SQL.totalesVentas, [null, new Date(hoy.hasta), null]],
    ['rankingProductos top 3 (todo el historial, admin: sin filtro)', SQL.rankingProductosSinFiltro, [null, null, null, 3]],
    ['rankingProductos top 3 (todo el historial, encargado)', SQL.rankingProductos, [null, null, [1], 3]],
    ['rankingProductos top 10 (todo, todas)', SQL.rankingProductos, [null, new Date(hoy.hasta), null, 10]],
    ['corteDeCaja (hoy, todas)', SQL.corteDeCaja, p(hoy)],
    ['corteDeCaja (hoy, encargado)', SQL.corteDeCaja, p(hoy, [1])],
    ['paresEnApartado', SQL.paresEnApartado, [ahora, null]],
    ['stockCritico (todas)', SQL.stockCritico, [null, 3]],
  ];
}

export async function principal() {
  if (!process.env.DATABASE_URL_PRUEBAS) throw new Error('Falta DATABASE_URL_PRUEBAS (la carga se genera solo en la base de pruebas).');
  const reloj = { ahora: () => new Date(AHORA) };
  const { contenedor, entorno, infra } = await crearContenedorOperaciones({ reloj });
  infra.pool.options.idleTimeoutMillis = 30_000; // apoyo-operaciones lo baja a 250 ms; aquí se mide la app real
  infra.pool.options.idleTimeoutMillis = 30_000; // apoyo-operaciones lo baja a 250 ms; aquí se mide la app real
  const dir = modulos();
  try {
    const inicio = performance.now();
    const c = await generarCarga(infra.pool, TOTAL_VENTAS);
    console.log(`Datos (${((performance.now() - inicio) / 1000).toFixed(1)} s): ${c.ventas} ventas (${c.ventas_hoy} hoy), ${c.partidas} partidas, ${c.anticipos} anticipos, ${c.apartados} apartados, ${c.productos} modelos, ${c.existencias} filas de existencias.`);
    console.log(`"Ahora" = ${AHORA}. Muestras por medición: ${MUESTRAS} (después de 3 de calentamiento). Node ${process.version}.\n`);

    const app = await crearApp({ contenedor, entorno }, { directorioModulos: dir });
    const [admin, encargado] = [await sesion(app, 'admin'), await sesion(app, 'encargado')];
    const api = (agente, ruta) => async () => {
      const r = await agente.get(ruta);
      if (r.status !== 200) throw new Error(`${ruta} respondió ${r.status}`);
      return r.text.length;
    };
    const ctx = async (usuario) => {
      const u = await contenedor.repos.usuarios.buscarPorUsuario(usuario);
      return crearContexto(contenedor.repos, { usuario: { id: u.id, usuario: u.usuario, nombre: u.nombre, rol: u.rol, sucursalId: u.sucursalId }, sucursalTrabajoId: u.sucursalId });
    };
    const [ctxAdmin, ctxEncargado] = [await ctx('admin'), await ctx('encargado')];

    const LENTAS = 5; // muestras de las mediciones que devuelven las 50 000 ventas
    const mediciones = [
      // [descripción, función, límite p95 o null, muestras]
      ['API GET /informes/resumen (admin)', api(admin, '/api/v1/informes/resumen'), LIMITE_RESUMEN],
      ['API GET /informes/resumen (encargado)', api(encargado, '/api/v1/informes/resumen'), LIMITE_RESUMEN],
      ['API GET /informes/reporte?periodo=todo (admin)', api(admin, '/api/v1/informes/reporte?periodo=todo'), LIMITE_REPORTE_TODO, LENTAS],
      ['API GET /informes/reporte?periodo=todo (encargado)', api(encargado, '/api/v1/informes/reporte?periodo=todo'), LIMITE_REPORTE_TODO, LENTAS],
      ['API GET /informes/reporte.csv?periodo=todo (admin)', api(admin, '/api/v1/informes/reporte.csv?periodo=todo'), null, LENTAS],
      ['API GET /informes/reporte?periodo=30 (admin)', api(admin, '/api/v1/informes/reporte?periodo=30'), null],
      ['API GET /informes/reporte?periodo=hoy (admin)', api(admin, '/api/v1/informes/reporte?periodo=hoy'), null],
      ['Caso de uso consultarResumen (admin)', () => consultarResumen(contenedor, ctxAdmin), null],
      ['Caso de uso consultarReporte todo (admin)', () => consultarReporte(contenedor, ctxAdmin, 'todo'), null, LENTAS],
      ['Caso de uso consultarReporte todo (encargado)', () => consultarReporte(contenedor, ctxEncargado, 'todo'), null, LENTAS],
    ];
    const ahora = new Date(AHORA);
    const hoy = rangoPeriodo('hoy', ahora);
    const todo = rangoPeriodo('todo', ahora);
    const inf = contenedor.repos.informes;
    mediciones.push(
      ['Puerto totalesVentas (hoy)', () => inf.totalesVentas(hoy), null],
      ['Puerto totalesVentas (todo)', () => inf.totalesVentas(todo), null],
      ['Puerto rankingProductos top 3 (todo el historial, admin)', () => inf.rankingProductos({ limite: 3 }), null],
      ['Puerto rankingProductos top 3 (todo el historial, encargado)', () => inf.rankingProductos({ limite: 3, sucursalIds: [1] }), null],
      ['Puerto rankingProductos completo (todo, CSV)', () => inf.rankingProductos({ ...todo, limite: Number.MAX_SAFE_INTEGER }), null],
      ['Puerto corteDeCaja (hoy)', () => inf.corteDeCaja(hoy), null],
      ['Puerto paresEnApartado', () => inf.paresEnApartado({ ahora }), null],
      ['Puerto stockCritico (todas)', () => inf.stockCritico({}), null],
      ['repos.ventas.listar (todo, 06; lo usa el reporte)', () => contenedor.repos.ventas.listar(todo), null, LENTAS],
      // Lo que la pantalla K1 muestra del reporte "todo" (totales + top 10), sin la lista completa de ventas.
      [
        'Reporte "todo" sin la lista de ventas (totales + top 10 + sucursales)',
        () => Promise.all([inf.totalesVentas(todo), inf.rankingProductos({ ...todo, limite: 10 }), contenedor.repos.sucursales.listar()]),
        null,
      ],
    );

    let falla = false;
    console.log('| Medición | Mediana (ms) | p95 (ms) | Máximo (ms) | Límite p95 | Resultado |');
    console.log('|---|---|---|---|---|---|');
    for (const [descripcion, fn, limite, muestras] of mediciones) {
      const r = await medir(fn, muestras);
      if (r.error) {
        if (limite) falla = true;
        console.log(`| ${descripcion} | — | — | — | ${limite ? `< ${limite}` : '—'} | ${limite ? 'NO CUMPLE' : 'falla'}: ${r.error} |`);
        continue;
      }
      const cumple = limite === null || r.p95 < limite;
      if (!cumple) falla = true;
      const kb = typeof r.ultimo === 'number' ? ` · ${(r.ultimo / 1024).toFixed(0)} KB` : '';
      console.log(`| ${descripcion}${kb} | ${r.mediana.toFixed(1)} | ${r.p95.toFixed(1)} | ${r.maximo.toFixed(1)} | ${limite ? `< ${limite}` : '—'} | ${limite ? (cumple ? 'cumple' : 'NO CUMPLE') : 'informativo'} |`);
    }

    if (PLANES) {
      for (const [nombre, sql, valores] of consultasDelPuerto(ahora)) {
        const { rows } = await infra.pool.query(`EXPLAIN (ANALYZE, BUFFERS, COSTS OFF) ${sql}`, valores);
        console.log(`\n── ${nombre}\n${rows.map((f) => f['QUERY PLAN']).join('\n')}`);
      }
    }
    return falla ? 1 : 0;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
    await cerrarContenedoresOperaciones();
    await cerrarInfraDePrueba();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  principal().then(
    (codigo) => process.exit(codigo),
    (error) => {
      console.error(`✖ ${error.stack ?? error.message}`);
      process.exit(1);
    },
  );
}
