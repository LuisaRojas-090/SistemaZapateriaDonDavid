// Medición de rendimiento del catálogo y del inventario con 2 000 modelos y 3 sucursales (backend/05, coordinado con 10).
//
//   node --import dotenv/config pruebas/carga/catalogo-inventario.js [--productos 2000] [--muestras 20]
//
// Usa SOLO la base de pruebas (DATABASE_URL_PRUEBAS, mismas protecciones que los contratos: se vacía).
// 1. Reinicia la base con la semilla (9 modelos, 3 sucursales activas, más la sucursal inactiva "Cerrada").
// 2. Genera modelos hasta llegar a --productos (5 marcas, 5 categorías, 3 géneros, 4 materiales, precios de
//    $500 a $1 490) con existencias en las 3 sucursales activas, tallas 22–30 (≈ 1 de cada 7 filas en 0 pares).
// 3. Levanta la app real (módulos de catálogo, inventario y autenticación) sobre PostgreSQL y mide con supertest
//    el tiempo de respuesta de punta a punta (consultas + casos de uso + JSON), en serie.
// Criterios (definición de backend/05): catálogo filtrado < 300 ms y inventario < 500 ms. Se exige el p95.
// Sale con código 1 si alguno no se cumple.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { pathToFileURL } from 'node:url';
import request from 'supertest';
import { crearApp } from '../../src/app.js';
import { cerrarContenedoresPg, crearContenedorPg, CONTRASENA } from '../postgres/apoyo-crud.js';
import { cerrarInfraDePrueba } from '../postgres/infra-de-prueba.js';

const argumento = (nombre, porOmision) => {
  const i = process.argv.indexOf(`--${nombre}`);
  return i === -1 ? porOmision : Number(process.argv[i + 1]);
};
const TOTAL_PRODUCTOS = argumento('productos', 2000);
const MUESTRAS = argumento('muestras', 20);
const LIMITE_CATALOGO = 300;
const LIMITE_INVENTARIO = 500;

const MEDICIONES = [
  // [grupo, descripción, ruta, ¿con sesión de admin?]
  ['catalogo', 'API catálogo sin filtros (página 1)', '/api/v1/catalogo/productos'],
  ['catalogo', 'API catálogo ?suc=Her-Vaz&tal=27', '/api/v1/catalogo/productos?suc=Her-Vaz&tal=27'],
  ['catalogo', 'API catálogo ?marca=Yukon&min=600&max=900&ord=precio_asc', '/api/v1/catalogo/productos?marca=Yukon&min=600&max=900&ord=precio_asc'],
  ['catalogo', 'API catálogo ?buscar=modelo 15&solo=1', '/api/v1/catalogo/productos?buscar=modelo%2015&solo=1'],
  ['catalogo', 'API catálogo ?cat=Vaquera&gen=Dama&suc=1&suc=2&ord=nombre', '/api/v1/catalogo/productos?cat=Vaquera&gen=Dama&suc=1&suc=2&ord=nombre'],
  ['catalogo', 'API filtros con conteos', '/api/v1/catalogo/filtros'],
  ['catalogo', 'API detalle DD-1110', '/api/v1/catalogo/productos/DD-1110'],
  ['inventario', 'API inventario (admin, todas las sucursales)', '/api/v1/productos', true],
  ['inventario', 'API inventario ?buscar=modelo 1&categoria=Trabajo', '/api/v1/productos?buscar=modelo%201&categoria=Trabajo', true],
  ['informativo', 'Página P2 /catalogo?suc=Her-Vaz (todas las tarjetas en HTML)', '/catalogo?suc=Her-Vaz'],
  ['informativo', 'Página K2 /panel/inventario (admin)', '/panel/inventario', true],
];

async function generarCarga(pool, total) {
  const { rows } = await pool.query('SELECT count(*)::int AS n FROM productos');
  const faltan = Math.max(total - rows[0].n, 0);
  await pool.query(
    `INSERT INTO productos (sku, nombre, marca, categoria, genero, material, precio_centavos, descripcion, tallas, creado_en, actualizado_en)
     SELECT 'CG-' || lpad(i::text, 5, '0'),
            'Modelo de carga ' || i,
            (ARRAY['Yukon', 'Hervaz', 'Caterpillar', 'Flexi', 'Rancher'])[1 + i % 5],
            (ARRAY['Casual', 'Trabajo', 'Vaquera', 'Guarache', 'Fútbol'])[1 + i % 5],
            (ARRAY['Caballero', 'Dama', 'Unisex'])[1 + i % 3],
            (ARRAY['Piel', 'Sintético', NULL, 'Gamuza'])[1 + i % 4],
            50000 + (i % 100) * 1000,
            'Modelo generado para la prueba de carga.',
            '{22,23,24,25,26,27,28,29,30}'::smallint[],
            now() - make_interval(mins => i), now()
       FROM generate_series(1, $1::int) AS i`,
    [faltan],
  );
  await pool.query(
    `INSERT INTO existencias (sku, sucursal_id, talla, pares)
     SELECT p.sku, s.id, t, (abs(hashtext(p.sku || s.id || t)) % 7)
       FROM productos p
       CROSS JOIN (SELECT id FROM sucursales WHERE activa) s
       CROSS JOIN generate_series(22, 30) AS t
      WHERE p.sku LIKE 'CG-%'`,
  );
  await pool.query('ANALYZE productos; ANALYZE existencias; ANALYZE fotos_producto; ANALYZE sucursales');
  const c = await pool.query(
    `SELECT (SELECT count(*) FROM productos)::int AS productos, (SELECT count(*) FROM existencias)::int AS existencias,
            (SELECT sum(pares) FROM existencias)::int AS pares, (SELECT count(*) FROM sucursales WHERE activa)::int AS sucursales`,
  );
  return c.rows[0];
}

function modulos() {
  const base = new URL('../../src/presentacion/modulos/', import.meta.url);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dd-modulos-carga-'));
  for (const m of ['dev', 'navegacion', 'autenticacion', 'catalogo', 'inventario']) {
    for (const archivo of ['rutas.js', 'api.js']) {
      const destino = new URL(`${m}/${archivo}`, base);
      if (!fs.existsSync(destino)) continue;
      fs.mkdirSync(path.join(dir, m), { recursive: true });
      fs.writeFileSync(path.join(dir, m, archivo), `export { default } from '${destino.href}';\nexport * from '${destino.href}';\n`);
    }
  }
  return dir;
}

const percentil = (valores, p) => {
  const orden = [...valores].sort((a, b) => a - b);
  return orden[Math.min(orden.length - 1, Math.ceil((p / 100) * orden.length) - 1)];
};

async function medir(agente, ruta, muestras = MUESTRAS) {
  for (let i = 0; i < Math.min(3, muestras); i += 1) await agente.get(ruta); // calentamiento (planes, JIT, caché de PostgreSQL)
  const tiempos = [];
  let estado = 0;
  let bytes = 0;
  for (let i = 0; i < muestras; i += 1) {
    const inicio = performance.now();
    const r = await agente.get(ruta);
    tiempos.push(performance.now() - inicio);
    estado = r.status;
    bytes = r.text?.length ?? 0;
  }
  return { estado, bytes, mediana: percentil(tiempos, 50), p95: percentil(tiempos, 95), maximo: Math.max(...tiempos) };
}

/** App del modo simulado con EXACTAMENTE los mismos datos (leídos de PostgreSQL con los repositorios de 05). */
async function appSimulada(reposPg, entorno, dir) {
  const { crearContenedor } = await import('../../src/configuracion/contenedor.js');
  const { estadoDePrueba } = await import('../unitarias/autenticacion/_infra.js');
  const estado = estadoDePrueba();
  estado.productos = await reposPg.productos.listar();
  estado.existencias = await reposPg.existencias.listar();
  const contenedor = await crearContenedor(entorno, { estadoInicial: estado, rutaDatos: null });
  return crearApp({ contenedor, entorno }, { directorioModulos: dir });
}

async function medirApp(app) {
  const anonimo = request.agent(app);
  const admin = request.agent(app);
  const sesion = await admin.post('/api/v1/sesion').send({ usuario: 'admin', contrasena: CONTRASENA });
  if (sesion.status !== 200) throw new Error(`No se pudo iniciar sesión como admin (${sesion.status}).`);
  const resultados = [];
  // Las páginas HTML con todas las tarjetas son informativas y lentas: 3 muestras.
  for (const [grupo, , ruta, conSesion] of MEDICIONES) resultados.push(await medir(conSesion ? admin : anonimo, ruta, grupo === 'informativo' ? 3 : MUESTRAS));
  return resultados;
}

export async function principal() {
  if (!process.env.DATABASE_URL_PRUEBAS) throw new Error('Falta DATABASE_URL_PRUEBAS (la carga se genera solo en la base de pruebas).');
  const { contenedor, entorno, infra } = await crearContenedorPg();
  const dir = modulos();
  try {
    const conteos = await generarCarga(infra.pool, TOTAL_PRODUCTOS);
    console.log(`Datos: ${conteos.productos} modelos, ${conteos.sucursales} sucursales activas, ${conteos.existencias} filas de existencias, ${conteos.pares} pares.`);
    console.log(`Muestras por consulta: ${MUESTRAS} (después de 3 de calentamiento). Node ${process.version}.`);
    console.log('Columna "simulado": la misma app y los mismos datos en memoria (costo de los casos de uso sin base de datos).\n');
    const pg = await medirApp(await crearApp({ contenedor, entorno }, { directorioModulos: dir }));
    const sim = await medirApp(await appSimulada(contenedor.repos, entorno, dir));

    let falla = false;
    console.log('| Consulta | HTTP | KB | PostgreSQL mediana (ms) | PostgreSQL p95 (ms) | Simulado mediana (ms) | Límite p95 | Resultado |');
    console.log('|---|---|---|---|---|---|---|---|');
    MEDICIONES.forEach(([grupo, descripcion], i) => {
      const r = pg[i];
      const limite = grupo === 'catalogo' ? LIMITE_CATALOGO : grupo === 'inventario' ? LIMITE_INVENTARIO : null;
      const cumple = r.estado === 200 && (limite === null || r.p95 < limite);
      if (!cumple && limite !== null) falla = true;
      const resultado = limite ? (cumple ? 'cumple' : 'NO CUMPLE') : 'informativo';
      console.log(`| ${descripcion} | ${r.estado} | ${(r.bytes / 1024).toFixed(0)} | ${r.mediana.toFixed(1)} | ${r.p95.toFixed(1)} | ${sim[i].mediana.toFixed(1)} | ${limite ? `< ${limite}` : '—'} | ${resultado} |`);
    });
    return falla ? 1 : 0;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
    await cerrarContenedoresPg();
    await cerrarInfraDePrueba();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  principal().then(
    (codigo) => process.exit(codigo),
    (error) => {
      console.error(`✖ ${error.message}`);
      process.exit(1);
    },
  );
}
