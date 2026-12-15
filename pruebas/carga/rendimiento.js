// Rendimiento del backend en modo PostgreSQL con 20 usuarios simultáneos (backend/10, "Qué revisa" 7).
//
//   node --import dotenv/config pruebas/carga/rendimiento.js [--usuarios 20] [--peticiones 15] [--sin-generar]
//
// Usa SOLO la base de pruebas (DATABASE_URL_PRUEBAS; se vacía, mismas protecciones que los contratos).
// 1. Reinicia la base (semilla + cuentas extra) y genera con SQL: 2 000 modelos más con existencias en las 3
//    sucursales activas, 50 000 ventas en 2 años (1–3 partidas), 6 000 anticipos, 3 000 apartados y 100 000
//    movimientos. Luego VACUUM ANALYZE. (--sin-generar reutiliza la carga si ya está.)
// 2. Levanta la app REAL en modo PostgreSQL en un puerto HTTP (app.listen) y mide de punta a punta con fetch:
//    cada endpoint con --usuarios usuarios simultáneos, --peticiones peticiones cada uno (tras 1 de calentamiento).
// Criterios (agents/backend/10): catálogo < 300 ms, inventario < 500 ms, movimientos por página < 200 ms,
// resumen de informes < 300 ms, venta < 150 ms — p95 con 20 usuarios simultáneos.
// Escribe pruebas/api-postgres/.resultados/rendimiento.json y sale con 1 si algún p95 no cumple.
import { performance } from 'node:perf_hooks';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { crearAppPg, cerrarTodo, guardarResultado, percentil, pool, reiniciar } from '../api-postgres/_apoyo.js';

const argumento = (nombre, porOmision) => {
  const i = process.argv.indexOf(`--${nombre}`);
  return i === -1 ? porOmision : Number(process.argv[i + 1]);
};
const USUARIOS = argumento('usuarios', 20);
const PETICIONES = argumento('peticiones', 15);
const GENERAR = !process.argv.includes('--sin-generar');

const LIMITES = { catalogo: 300, inventario: 500, movimientos: 200, resumen: 300, venta: 150 };

async function generarCarga() {
  const cliente = await pool().connect();
  try {
    await cliente.query('SET statement_timeout = 0');
    await cliente.query(
      `INSERT INTO productos (sku, nombre, marca, categoria, genero, material, precio_centavos, descripcion, tallas)
       SELECT 'CG-' || lpad(i::text, 5, '0'), 'Modelo de carga ' || i,
              (ARRAY['Yukon', 'Hervaz', 'Caterpillar', 'Flexi', 'Rancher'])[1 + i % 5],
              (ARRAY['Casual', 'Trabajo', 'Vaquera', 'Guarache', 'Fútbol'])[1 + i % 5],
              (ARRAY['Caballero', 'Dama', 'Unisex'])[1 + i % 3], (ARRAY['Piel', 'Sintético', 'Gamuza'])[1 + i % 3],
              50000 + (i % 100) * 1000, 'Modelo generado para la prueba de carga.', '{22,23,24,25,26,27,28,29,30}'::smallint[]
         FROM generate_series(1, 2000) AS i`,
    );
    await cliente.query(
      `INSERT INTO existencias (sku, sucursal_id, talla, pares)
       SELECT p.sku, s.id, t, CASE WHEN abs(hashtext(p.sku || s.id || t)) % 7 = 0 THEN 0 ELSE 1 + abs(hashtext(p.sku || s.id || t)) % 9 END
         FROM productos p CROSS JOIN (SELECT id FROM sucursales WHERE activa) s CROSS JOIN generate_series(22, 30) AS t
        WHERE p.sku LIKE 'CG-%'`,
    );
    // Existencia amplia para las ventas medidas (no se agota durante la prueba).
    await cliente.query("UPDATE existencias SET pares = 5000 WHERE sku IN ('CG-00001', 'CG-00002', 'CG-00003') AND talla = 26");
    await cliente.query(
      `INSERT INTO ventas (folio, sucursal_id, usuario_id, forma_pago, origen, total_centavos, fecha)
       SELECT 'V-' || lpad(i::text, 6, '0'), 1 + i % 3, 1 + i % 3,
              (ARRAY['Efectivo', 'Tarjeta de débito', 'Tarjeta de crédito', 'Transferencia']::forma_pago[])[1 + (i / 3) % 4],
              'Mostrador', 0, now() - make_interval(secs => (i - 1) * (730 * 86400.0 / 50000))
         FROM generate_series(1, 50000) AS i`,
    );
    await cliente.query(
      `INSERT INTO partidas_venta (folio, renglon, sku, nombre, talla, pares, precio_unitario_centavos, subtotal_centavos)
       SELECT v.folio, r, p.sku, p.nombre, 22 + (v.i + r) % 9, 1 + (v.i * r) % 2, p.precio_centavos, p.precio_centavos * (1 + (v.i * r) % 2)
         FROM (SELECT folio, substr(folio, 3)::int AS i FROM ventas) v
         CROSS JOIN LATERAL generate_series(1, 1 + v.i % 3) AS r
         JOIN productos p ON p.sku = 'CG-' || lpad((1 + abs(hashtext(v.folio || r)) % (CASE WHEN r = 1 THEN 40 ELSE 2000 END))::text, 5, '0')`,
    );
    await cliente.query('UPDATE ventas v SET total_centavos = s.t FROM (SELECT folio, sum(subtotal_centavos) AS t FROM partidas_venta GROUP BY folio) s WHERE s.folio = v.folio');
    await cliente.query("UPDATE folios SET ultimo = 50000 WHERE tipo = 'V'");
    await cliente.query(
      `INSERT INTO anticipos (apartado_folio, sucursal_id, usuario_id, monto_centavos, forma_pago, fecha)
       SELECT 'AP-' || lpad(i::text, 6, '0'), 1 + i % 3, 1, 10000 + (i % 50) * 1000,
              (ARRAY['Efectivo', 'Transferencia']::forma_pago[])[1 + i % 2], now() - make_interval(secs => i * (730 * 86400.0 / 6000))
         FROM generate_series(1, 6000) AS i`,
    );
    await cliente.query(
      `INSERT INTO apartados (folio, cliente_id, sku, nombre, talla, pares, sucursal_id, total_centavos, anticipo_sugerido_centavos,
                              anticipo_pagado_centavos, estado, fecha_solicitud, fecha_limite)
       SELECT 'AP-' || lpad(i::text, 6, '0'), 4, 'CG-' || lpad((1 + i % 2000)::text, 5, '0'), 'Modelo de carga', 25, 1 + i % 3, 1 + i % 3,
              100000, 15000, CASE WHEN e IN ('Apartado', 'Recogido') THEN 15000 ELSE 0 END, e, f, f + interval '720 hours'
         FROM generate_series(1, 3000) AS i
         CROSS JOIN LATERAL (SELECT now() - make_interval(hours => i * 6) AS f) x
         CROSS JOIN LATERAL (SELECT CASE WHEN i <= 100 THEN (ARRAY['Registrada', 'WhatsApp abierto', 'Confirmada', 'Apartado']::estado_apartado[])[1 + i % 4]
                                         ELSE (ARRAY['Recogido', 'Cancelado', 'Vencido']::estado_apartado[])[1 + i % 3] END AS e) y`,
    );
    await cliente.query("UPDATE folios SET ultimo = 3000 WHERE tipo = 'AP'");
    await cliente.query(
      `INSERT INTO movimientos (fecha, tipo, usuario_id, usuario, nombre, rol, sucursal_base, sucursal_id, destino_id, recibe, sku, nombre_producto, talla, pares, motivo)
       SELECT now() - make_interval(secs => i * (730 * 86400.0 / 100000)),
              t.tipo::tipo_movimiento, u.id, u.usuario, u.nombre, u.rol, u.base, 1 + i % 3,
              CASE WHEN t.tipo = 'Traspaso' THEN 1 + (i + 1) % 3 END, '',
              'CG-' || lpad((1 + i % 2000)::text, 5, '0'), 'Modelo de carga ' || (1 + i % 2000), 22 + i % 9, 1 + i % 3,
              CASE t.tipo WHEN 'Venta' THEN 'Venta en mostrador' WHEN 'Entrada' THEN 'Alta / entrada de mercancía'
                          WHEN 'Salida' THEN 'Ajuste desde edición' WHEN 'Traspaso' THEN 'Envío T-000001: sale de A hacia B'
                          ELSE 'Confirmó el apartado AP-000001 (cliente cliente1)' END
         FROM generate_series(1, 100000) AS i
         CROSS JOIN LATERAL (SELECT (ARRAY['Venta', 'Venta', 'Venta', 'Entrada', 'Salida', 'Traspaso', 'Apartado'])[1 + i % 7] AS tipo) t
         CROSS JOIN LATERAL (SELECT * FROM (VALUES (1, 'admin', 'Administrador', 'admin', 'Todas'), (2, 'encargado', 'Encargado Don David', 'encargado', 'Don David'),
                                                    (3, 'vendedor', 'Vendedor El Inge', 'vendedor', 'El Inge')) AS v(id, usuario, nombre, rol, base)
                              WHERE v.id = 1 + i % 3) u`,
    );
    await cliente.query('VACUUM ANALYZE');
    const { rows } = await cliente.query(
      `SELECT (SELECT count(*) FROM productos)::int AS productos, (SELECT count(*) FROM existencias)::int AS existencias,
              (SELECT count(*) FROM ventas)::int AS ventas, (SELECT count(*) FROM partidas_venta)::int AS partidas,
              (SELECT count(*) FROM anticipos)::int AS anticipos, (SELECT count(*) FROM apartados)::int AS apartados,
              (SELECT count(*) FROM movimientos)::int AS movimientos`,
    );
    return rows[0];
  } finally {
    await cliente.query('RESET statement_timeout').catch(() => {});
    cliente.release();
  }
}

async function iniciarSesion(base, usuario) {
  const r = await fetch(`${base}/api/v1/sesion`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ usuario, contrasena: 'semilla' }) });
  if (r.status !== 200) throw new Error(`inicio de sesión de ${usuario}: ${r.status}`);
  return r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
}

/** USUARIOS usuarios simultáneos; cada uno hace 1 de calentamiento y PETICIONES medidas. */
async function medir(nombre, hacer) {
  const tiempos = [];
  const errores = [];
  await Promise.all(
    Array.from({ length: USUARIOS }, async (_, u) => {
      await hacer(u, -1).catch(() => {});
      for (let i = 0; i < PETICIONES; i += 1) {
        const inicio = performance.now();
        const status = await hacer(u, i);
        const ms = performance.now() - inicio;
        if (status >= 400) errores.push(status);
        else tiempos.push(ms);
      }
    }),
  );
  const r = {
    muestras: tiempos.length,
    errores: errores.length,
    p50: Math.round(percentil(tiempos, 50)),
    p95: Math.round(percentil(tiempos, 95)),
    max: Math.round(Math.max(...tiempos)),
    limite: LIMITES[nombre] ?? null,
  };
  r.cumple = r.limite === null ? null : r.p95 < r.limite && r.errores === 0;
  return r;
}

export async function principal() {
  let conteos = null;
  if (GENERAR) {
    await reiniciar();
    const t = performance.now();
    conteos = await generarCarga();
    conteos.msGeneracion = Math.round(performance.now() - t);
    console.log(`Carga generada en ${conteos.msGeneracion} ms: ${JSON.stringify(conteos)}`);
  }
  const { app } = await crearAppPg({ reiniciarBase: false });
  const servidor = app.listen(0);
  await new Promise((r) => servidor.once('listening', r));
  const base = `http://127.0.0.1:${servidor.address().port}`;
  await pool().query('DELETE FROM limites_intentos'); // contadores de corridas anteriores (base de pruebas)
  // En serie: 6 o más inicios de sesión simultáneos del mismo usuario desde una IP reciben 429 (B-007).
  const admins = [];
  const cajas = [];
  for (let i = 0; i < USUARIOS; i += 1) {
    admins.push(await iniciarSesion(base, 'admin'));
    cajas.push(await iniciarSesion(base, ['vendedor', 'encargado', 'admin'][i % 3]));
  }
  const get = (ruta, cookie) => fetch(`${base}${ruta}`, { headers: cookie ? { cookie } : {} }).then(async (r) => { await r.arrayBuffer(); return r.status; });
  const filtrosCatalogo = ['', '?suc=Her-Vaz&tal=27', '?marca=Yukon&min=600&max=900&ord=precio-asc', '?buscar=modelo%2015&solo=1', '?cat=Vaquera&gen=Dama&ord=nombre&pagina=3', '?top=1'];

  const resultados = {
    usuarios: USUARIOS,
    peticionesPorUsuario: PETICIONES,
    conteos,
    catalogo: await medir('catalogo', (u, i) => get(`/api/v1/catalogo/productos${filtrosCatalogo[(u + i + 6) % filtrosCatalogo.length]}`)),
    inventario: await medir('inventario', (u) => get('/api/v1/productos', admins[u])),
    movimientos: await medir('movimientos', (u, i) => get(`/api/v1/movimientos?pagina=${1 + ((u * 7 + i + 1) % 40)}${i % 2 ? '&tipo=Venta' : ''}`, admins[u])),
    resumen: await medir('resumen', (u) => get('/api/v1/informes/resumen', admins[u])),
    venta: await medir('venta', (u) =>
      fetch(`${base}/api/v1/ventas`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie: cajas[u] },
        body: JSON.stringify({ sucursalId: [2, 1, 1 + (u % 3)][u % 3], formaPago: 'Efectivo', partidas: [{ sku: `CG-0000${1 + (u % 3)}`, talla: 26, pares: 1 }], idOperacion: randomUUID() }),
      }).then(async (r) => { await r.arrayBuffer(); return r.status; }),
    ),
    informativo: {
      reporteTodo: await medir('reporteTodo', (u) => get('/api/v1/informes/reporte?periodo=todo', admins[u])),
      paginaCatalogo: await medir('paginaCatalogo', () => get('/catalogo')),
    },
  };
  servidor.close();
  guardarResultado('rendimiento.json', resultados);
  console.log('\n| Medición | p50 (ms) | p95 (ms) | máx (ms) | límite p95 | errores | ¿cumple? |\n|---|--:|--:|--:|--:|--:|:-:|');
  for (const [k, r] of [...Object.entries(resultados).filter(([, v]) => v && v.p95 !== undefined), ...Object.entries(resultados.informativo)]) {
    console.log(`| ${k} | ${r.p50} | ${r.p95} | ${r.max} | ${r.limite ?? '—'} | ${r.errores} | ${r.cumple === null ? 'informativo' : r.cumple ? '✔' : '✖'} |`);
  }
  await cerrarTodo();
  const fallas = Object.entries(resultados).filter(([, v]) => v && v.cumple === false).map(([k]) => k);
  if (fallas.length) {
    console.log(`\nNo cumplen: ${fallas.join(', ')}`);
    process.exitCode = 1;
  }
  return resultados;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  principal().catch(async (error) => {
    console.error(error);
    await cerrarTodo().catch(() => {});
    process.exit(1);
  });
}
