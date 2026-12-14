// Productos, existencias, sucursales y fotos en modo PostgreSQL (dueño: backend/05).
//
//   node --import dotenv/config --test --test-concurrency=1 pruebas/postgres/crud.test.js
//
// 1. Suites de contrato `sucursales`, `productos`, `existencias` y `sesionesFotos` (la foto es de 05).
// 2. Garantías propias de PostgreSQL: descuentos concurrentes sin negativos (también entre unidades de trabajo),
//    bloqueo de las filas del modelo al editar, tallas desde existencias, fotos en `fotos_producto`,
//    restricciones de la base (principal activa, nombre normalizado) y almacén de fotos (tipo real, tamaño,
//    escritura atómica, rutas ajenas).
// 3. El catálogo da EXACTAMENTE lo mismo que el modo simulado con la semilla (filtros, conteos, orden).
// 4. Público: solo /catalogo/*, sin sucursales inactivas ni datos internos.
// Sin DATABASE_URL_PRUEBAS se omite.
import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import sucursales from '../contratos/suites/sucursales.js';
import productos from '../contratos/suites/productos.js';
import existencias from '../contratos/suites/existencias.js';
import sesionesFotos from '../contratos/suites/sesiones-fotos.js';
import { idsSemilla, rechazaCon } from '../contratos/suites/_ayuda.js';
import { crearInfraDePrueba, cerrarInfraDePrueba } from './infra-de-prueba.js';
import { crearAlmacenFotos } from '../../src/infraestructura/postgres/almacen-fotos.js';
import { consultarCatalogo, consultarDetalle, consultarFiltros, consultarPortada } from '../../src/aplicacion/casos-uso/catalogo/index.js';

const url = process.env.DATABASE_URL_PRUEBAS;
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const WEBP = new Uint8Array([...Buffer.from('RIFF'), 0, 0, 0, 0, ...Buffer.from('WEBP')]);

async function conInfra(prueba) {
  const infra = await crearInfraDePrueba(url);
  try {
    return await prueba(infra);
  } finally {
    await infra.cerrar();
  }
}

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

if (!url) {
  test.skip('CRUD · postgres (falta DATABASE_URL_PRUEBAS)');
} else {
  const apoyo = await import('./apoyo-crud.js');
  const simulado = await import('../unitarias/autenticacion/_infra.js');
  after(async () => {
    await apoyo.cerrarContenedoresPg();
    await cerrarInfraDePrueba();
  });

  // ── 1. Contratos ──────────────────────────────────────────────────────────────────────────
  describe('Contrato · postgres (backend/05)', () => {
    const crear = () => crearInfraDePrueba(url);
    sucursales(crear);
    productos(crear);
    existencias(crear);
    sesionesFotos(crear);
  });

  // ── 2. Garantías de PostgreSQL ────────────────────────────────────────────────────────────
  describe('Existencias · concurrencia y bloqueos', () => {
    test('10 descuentos simultáneos sobre 3 pares: 3 se aplican, 7 reciben conflicto con disponibles, nunca negativos', () =>
      conInfra(async ({ repos, pool }) => {
        const { herVaz } = await idsSemilla(repos);
        await repos.existencias.fijar('DD-1110', herVaz, 30, 3);
        const r = await Promise.allSettled(Array.from({ length: 10 }, () => repos.existencias.descontar('DD-1110', herVaz, 30, 1)));
        assert.equal(r.filter((x) => x.status === 'fulfilled').length, 3);
        const rechazos = r.filter((x) => x.status === 'rejected');
        assert.equal(rechazos.length, 7);
        assert.ok(rechazos.every((x) => x.reason.tipo === 'conflicto' && x.reason.datos.disponibles === 0 && x.reason.datos.talla === 30));
        assert.deepEqual(r.filter((x) => x.status === 'fulfilled').map((x) => x.value.pares).sort(), [0, 1, 2]);
        assert.equal((await repos.existencias.obtener('DD-1110', herVaz, 30)).pares, 0);
        const { rows } = await pool.query('SELECT min(pares) AS minimo FROM existencias');
        assert.ok(rows[0].minimo >= 0);
      }));

    test('dos unidades de trabajo por el último par: una confirma y la otra se revierte entera con conflicto', () =>
      conInfra(async ({ repos, unidadDeTrabajo }) => {
        const { herVaz, donDavid } = await idsSemilla(repos);
        await repos.existencias.fijar('DD-1110', herVaz, 30, 1);
        const vender = () =>
          unidadDeTrabajo.ejecutar(async (tx) => {
            await tx.existencias.sumar('DD-1110', donDavid, 31, 1); // otro cambio que debe revertirse con el fallo
            await esperar(30);
            return tx.existencias.descontar('DD-1110', herVaz, 30, 1);
          });
        const r = await Promise.allSettled([vender(), vender()]);
        assert.equal(r.filter((x) => x.status === 'fulfilled').length, 1);
        assert.equal(r.find((x) => x.status === 'rejected').reason.tipo, 'conflicto');
        assert.equal((await repos.existencias.obtener('DD-1110', herVaz, 30)).pares, 0);
        assert.equal((await repos.existencias.obtener('DD-1110', donDavid, 31)).pares, 1, 'solo la unidad que confirmó sumó');
      }));

    test('dentro de una unidad, listar({ sku }) bloquea las filas del modelo: un descuento concurrente espera al COMMIT', () =>
      conInfra(async ({ repos, unidadDeTrabajo }) => {
        const { herVaz } = await idsSemilla(repos);
        const orden = [];
        let avisar;
        const bloqueado = new Promise((r) => { avisar = r; });
        const edicion = unidadDeTrabajo.ejecutar(async (tx) => {
          const filas = await tx.existencias.listar({ sku: 'DD-1110' });
          assert.ok(filas.length > 0);
          avisar();
          await esperar(300);
          await tx.existencias.fijar('DD-1110', herVaz, 30, 10);
          orden.push('edicion');
        });
        await bloqueado;
        const venta = repos.existencias.descontar('DD-1110', herVaz, 30, 1).then((e) => {
          orden.push('venta');
          return e;
        });
        await Promise.all([edicion, venta]);
        assert.deepEqual(orden, ['edicion', 'venta']);
        assert.equal((await repos.existencias.obtener('DD-1110', herVaz, 30)).pares, 9, 'la venta se aplicó sobre lo editado');
        // Fuera de una unidad, listar no bloquea.
        const libre = await Promise.race([repos.existencias.listar({ sku: 'DD-1110' }).then(() => 'libre'), esperar(2000).then(() => 'bloqueado')]);
        assert.equal(libre, 'libre');
      }));

    test('validación sin tocar la base: pares no enteros, sucursal o talla imposibles', () =>
      conInfra(async ({ repos }) => {
        const { herVaz } = await idsSemilla(repos);
        await rechazaCon(repos.existencias.sumar('DD-1110', herVaz, 30, 1.5), 'validacion');
        await rechazaCon(repos.existencias.descontar('DD-1110', herVaz, 30, -1), 'validacion');
        assert.equal(await repos.existencias.obtener('DD-1110', 'abc', 30), null);
        assert.deepEqual(await repos.existencias.listar({ sucursalId: 'abc' }), []);
        assert.deepEqual(await repos.existencias.listar({ skus: [] }), []);
        await rechazaCon(repos.existencias.descontar('DD-1110', 'abc', 30, 1), 'conflicto', (e) => assert.equal(e.datos.disponibles, 0));
        await rechazaCon(repos.existencias.sumar('NO-EXISTE', herVaz, 30, 1), 'no_encontrado');
        // Ids como texto (vienen de la URL) dan lo mismo que como número.
        const comoNumero = await repos.existencias.listar({ sucursalId: herVaz, sku: 'DD-1110' });
        assert.ok(comoNumero.length > 0);
        assert.deepEqual(await repos.existencias.listar({ sucursalIds: [String(herVaz)], sku: 'DD-1110' }), comoNumero);
        assert.deepEqual(await repos.existencias.listar({ sucursalId: String(herVaz), sku: 'dd-1110' }), comoNumero);
      }));
  });

  describe('Productos · tallas, fotos y dinero', () => {
    test('las tallas del modelo incluyen las de existencias (aun con 0 pares) además de las declaradas', () =>
      conInfra(async ({ repos }) => {
        const { donDavid } = await idsSemilla(repos);
        assert.deepEqual([...(await repos.productos.obtener('DD-1130')).tallas], [22, 23, 24, 25, 26], 'declaradas, sin existencias');
        await repos.existencias.fijar('DD-1110', donDavid, 31, 0);
        assert.deepEqual([...(await repos.productos.obtener('DD-1110')).tallas], [25, 26, 27, 28, 29, 30, 31]);
      }));

    test('fotos: se guardan en fotos_producto por ranura; reemplazar y quitar; el producto se revierte con la unidad', () =>
      conInfra(async ({ repos, unidadDeTrabajo, pool }) => {
        await repos.productos.actualizar('DD-1110', { fotos: ['/fotos/a.jpg', null, '/fotos/c.jpg'] });
        let p = await repos.productos.obtener('DD-1110');
        assert.deepEqual([...p.fotos], ['/fotos/a.jpg', null, '/fotos/c.jpg', null]);
        await repos.productos.actualizar('DD-1110', { fotos: [null, '/fotos/b.jpg', '/fotos/c.jpg', null] });
        p = await repos.productos.obtener('DD-1110');
        assert.deepEqual([...p.fotos], [null, '/fotos/b.jpg', '/fotos/c.jpg', null]);
        const { rows } = await pool.query("SELECT ranura, ruta FROM fotos_producto WHERE sku = 'DD-1110' ORDER BY ranura");
        assert.deepEqual(rows, [{ ranura: 1, ruta: '/fotos/b.jpg' }, { ranura: 2, ruta: '/fotos/c.jpg' }]);
        await rechazaCon(
          unidadDeTrabajo.ejecutar(async (tx) => {
            await tx.productos.actualizar('DD-1110', { fotos: [], nombre: 'Cambiado' });
            throw Object.assign(new Error('falla'), { tipo: 'interno' });
          }),
          'interno',
        );
        p = await repos.productos.obtener('DD-1110');
        assert.equal(p.nombre, 'Bota Roper Piel Miel');
        assert.deepEqual([...p.fotos], [null, '/fotos/b.jpg', '/fotos/c.jpg', null]);
        // Sin `fotos` en los cambios, las fotos no se tocan.
        await repos.productos.actualizar('DD-1110', { precio: 1350.25 });
        assert.deepEqual([...(await repos.productos.obtener('DD-1110')).fotos], [null, '/fotos/b.jpg', '/fotos/c.jpg', null]);
      }));

    test('precio en centavos, material vacío como NULL, normalización como el simulado y fechas del caso de uso', () =>
      conInfra(async ({ repos, pool }) => {
        const creado = new Date('2026-12-01T10:00:00Z');
        const p = await repos.productos.crear({ sku: ' dd-2100 ', nombre: '  Bota   Nueva ', marca: 'Yukon', categoria: 'Trabajo', genero: 'Unisex', material: '', precio: 1299.999, tallas: [26, '25', 26], fotos: ['/fotos/x.jpg'], creadoEn: creado, actualizadoEn: creado });
        assert.equal(p.sku, 'DD-2100');
        assert.equal(p.nombre, 'Bota Nueva');
        assert.equal(p.precio, 1300);
        assert.deepEqual([...p.tallas], [25, 26]);
        assert.equal(p.fotos[0], '/fotos/x.jpg');
        assert.equal(p.creadoEn, creado.toISOString());
        const { rows } = await pool.query("SELECT precio_centavos, material FROM productos WHERE sku = 'DD-2100'");
        assert.deepEqual(rows[0], { precio_centavos: 130000, material: null });
        const despues = new Date('2026-12-02T10:00:00Z');
        const c = await repos.productos.actualizar('DD-2100', { material: '  Piel   de res ', actualizadoEn: despues.toISOString() });
        assert.equal(c.material, 'Piel de res');
        assert.equal(c.actualizadoEn, despues.toISOString());
        assert.equal(c.creadoEn, creado.toISOString(), 'creadoEn no cambia');
        assert.equal((await repos.productos.actualizar('DD-2100', {})).nombre, 'Bota Nueva');
        assert.deepEqual(await repos.productos.listar({ skus: [] }), []);
      }));
  });

  describe('Sucursales · restricciones de la base', () => {
    test('la principal no se desactiva ni en la base (M-SU-03); renombrarse a sí misma con otras mayúsculas se permite', () =>
      conInfra(async ({ repos, pool }) => {
        const { donDavid, elInge } = await idsSemilla(repos);
        await rechazaCon(repos.sucursales.actualizar(donDavid, { activa: false }), 'conflicto', (e) => {
          assert.equal(e.message, 'La sucursal principal no se puede desactivar.');
          assert.equal(e.campos.activa, 'La sucursal principal no se puede desactivar.');
        });
        assert.equal((await repos.sucursales.obtener(donDavid)).activa, true);
        assert.equal((await repos.sucursales.actualizar(elInge, { nombre: '  EL   inge ' })).nombre, 'EL inge');
        await rechazaCon(repos.sucursales.crear({ nombre: 'Otra principal', principal: true }), 'conflicto');
        const sinWa = await repos.sucursales.actualizar(elInge, { whatsapp: '' });
        assert.equal(sinWa.whatsapp, '');
        const { rows } = await pool.query('SELECT whatsapp FROM sucursales WHERE id = $1', [elInge]);
        assert.equal(rows[0].whatsapp, null);
        assert.equal(await repos.sucursales.obtener('abc'), null);
        await rechazaCon(repos.sucursales.actualizar('abc', { activa: true }), 'no_encontrado');
        assert.equal((await repos.sucursales.buscarPorNombre('  her-VAZ ')).nombre, 'Her-Vaz');
      }));

    test('orden igual al simulado: principal primero y luego por nombre (es-MX), no por id', () =>
      conInfra(async ({ repos }) => {
        await repos.sucursales.crear({ nombre: 'Ábaco' });
        await repos.sucursales.crear({ nombre: 'Centro' });
        assert.deepEqual((await repos.sucursales.listar()).map((s) => s.nombre), ['Don David', 'Ábaco', 'Centro', 'El Inge', 'Her-Vaz']);
      }));
  });

  describe('AlmacenFotos · archivos', () => {
    const crear = (infra) => {
      const ruta = fs.mkdtempSync(path.join(os.tmpdir(), 'dd-fotos-05-'));
      return { ruta, almacen: crearAlmacenFotos({ ejecutor: infra.pool, rutaFotos: ruta }) };
    };

    test('acepta JPEG, PNG y WebP por su firma; rechaza tipo falso, tipo distinto al declarado y más de 2 MB (M-PR-09)', () =>
      conInfra(async (infra) => {
        const { ruta, almacen } = crear(infra);
        try {
          for (const [bytes, tipo, ext] of [[JPEG, 'image/jpeg', 'jpg'], [PNG, 'image/png', 'png'], [WEBP, 'image/webp', 'webp']]) {
            const u = await almacen.guardar({ sku: 'dd-1110', ranura: 1, contenido: bytes, tipoMime: tipo });
            assert.match(u, new RegExp(`^/fotos/DD-1110-1-\\d+-[0-9a-f]+\\.${ext}$`));
            assert.ok(fs.existsSync(path.join(ruta, path.basename(u))));
          }
          const invalida = (e) => assert.equal(e.campos.foto, 'La imagen debe ser JPEG, PNG o WebP de hasta 2 MB.');
          await rechazaCon(almacen.guardar({ sku: 'DD-1110', ranura: 0, contenido: Buffer.from('<svg/>'), tipoMime: 'image/jpeg' }), 'validacion', invalida);
          await rechazaCon(almacen.guardar({ sku: 'DD-1110', ranura: 0, contenido: PNG, tipoMime: 'image/jpeg' }), 'validacion', invalida);
          const grande = Buffer.concat([Buffer.from(JPEG), Buffer.alloc(2 * 1024 * 1024)]);
          await rechazaCon(almacen.guardar({ sku: 'DD-1110', ranura: 0, contenido: grande, tipoMime: 'image/jpeg' }), 'validacion', invalida);
          assert.equal(fs.readdirSync(ruta).filter((n) => n.endsWith('.tmp')).length, 0, 'sin temporales');
          assert.equal(fs.readdirSync(ruta).length, 3);
        } finally {
          fs.rmSync(ruta, { recursive: true, force: true });
        }
      }));

    test('eliminar borra el archivo y cualquier fila que aún lo referencie; ignora URLs ajenas y rutas fuera de la carpeta', () =>
      conInfra(async (infra) => {
        const { ruta, almacen } = crear(infra);
        const centinela = path.join(path.dirname(ruta), `centinela-${path.basename(ruta)}.jpg`);
        fs.writeFileSync(centinela, 'x');
        try {
          const u = await almacen.guardar({ sku: 'DD-1110', ranura: 0, contenido: JPEG, tipoMime: 'image/jpeg' });
          await infra.repos.productos.actualizar('DD-1110', { fotos: [u] });
          await almacen.eliminar(u);
          assert.equal(fs.existsSync(path.join(ruta, path.basename(u))), false);
          assert.deepEqual([...(await infra.repos.productos.obtener('DD-1110')).fotos], [null, null, null, null]);
          for (const ajena of ['/otra/ruta.jpg', `/fotos/../${path.basename(centinela)}`, '/fotos/..%2F..%2Fpackage.json', null, 42]) {
            await almacen.eliminar(ajena);
          }
          assert.ok(fs.existsSync(centinela));
        } finally {
          fs.rmSync(ruta, { recursive: true, force: true });
          fs.rmSync(centinela, { force: true });
        }
      }));
  });

  // ── 3. Catálogo igual al simulado ─────────────────────────────────────────────────────────
  describe('Catálogo · mismo resultado que el modo simulado (semilla)', () => {
    const CONSULTAS = [
      {},
      { suc: 'Her-Vaz' },
      { suc: '3', tal: '30' },
      { suc: ['Don David', 'El Inge'], tal: ['25', '26'] },
      { marca: 'Yukon' },
      { cat: 'Vaquera', gen: 'Caballero' },
      { mat: 'Piel' },
      { min: '700', max: '1300' },
      { buscar: 'bota' },
      { buscar: 'DD-11' },
      { buscar: 'PIEL' },
      { solo: '1' },
      { top: '1' },
      { ord: 'precio_asc' },
      { ord: 'precio_desc' },
      { ord: 'nombre' },
      { suc: 'Cerrada' },
      { tal: '99', ord: 'x' },
      { solo: '1', ord: 'nombre', pagina: '1' },
    ];
    // Las fechas de alta de la semilla son "ahora" en cada modo: no son parte de la comparación.
    const sinFechas = (valor) =>
      JSON.parse(JSON.stringify(valor), (k, v) => (['creadoEn', 'actualizadoEn', 'creadaEn'].includes(k) ? undefined : v));

    test('productos (filtros, orden, paginación), filtros con conteos, portada y detalle', async () => {
      const sim = await simulado.crearContenedorDePrueba();
      const pg = await apoyo.crearContenedorPg();
      const publico = { rol: null, esPersonal: false };
      for (const consulta of CONSULTAS) {
        const a = await consultarCatalogo(sim.contenedor, publico, consulta);
        const b = await consultarCatalogo(pg.contenedor, publico, consulta);
        assert.deepEqual(sinFechas(b), sinFechas(a), `catálogo ${JSON.stringify(consulta)}`);
      }
      assert.deepEqual(sinFechas(await consultarFiltros(pg.contenedor, publico)), sinFechas(await consultarFiltros(sim.contenedor, publico)));
      for (const sku of ['DD-1110', 'dd-1130', 'DD-1045']) {
        assert.deepEqual(sinFechas(await consultarDetalle(pg.contenedor, publico, { sku })), sinFechas(await consultarDetalle(sim.contenedor, publico, { sku })), sku);
      }
      // Portada: más vendidos y categorías idénticos; las sugerencias dependen del orden por fecha de alta,
      // que en la semilla es la misma para todos (empate → orden del repositorio, también idéntico).
      assert.deepEqual(sinFechas(await consultarPortada(pg.contenedor, publico)), sinFechas(await consultarPortada(sim.contenedor, publico)));
    });
  });

  // ── 4. Público ────────────────────────────────────────────────────────────────────────────
  describe('Público · solo /catalogo/*, sin sucursales inactivas ni datos internos', () => {
    test('sin sesión: catálogo 200 sin "Cerrada"; endpoints internos 401', async () => {
      const { crearApp } = await import('../../src/app.js');
      const { directorioModulos, limpiar } = modulosReales(['dev', 'navegacion', 'autenticacion', 'catalogo', 'inventario', 'administracion']);
      try {
        const { contenedor, entorno } = await apoyo.crearContenedorPg();
        await contenedor.repos.existencias.fijar('DD-1110', 4, 26, 9); // pares en la sucursal inactiva "Cerrada"
        const app = await crearApp({ contenedor, entorno }, { directorioModulos });
        const anonimo = request(app);
        for (const ruta of ['/api/v1/catalogo/productos', '/api/v1/catalogo/productos/DD-1110', '/api/v1/catalogo/filtros']) {
          const r = await anonimo.get(ruta);
          assert.equal(r.status, 200, ruta);
          assert.doesNotMatch(r.text, /Cerrada/, `${ruta}: sin la sucursal inactiva`);
          assert.doesNotMatch(r.text, /hashContrasena|hash_contrasena|precio_centavos|sucursal_id|"usuario"/, `${ruta}: sin datos internos ni columnas crudas`);
        }
        const detalle = await anonimo.get('/api/v1/catalogo/productos/DD-1110');
        assert.ok(detalle.body.producto.sucursales.every((s) => s.activa === true));
        for (const [m, ruta] of [['get', '/api/v1/productos'], ['post', '/api/v1/productos'], ['put', '/api/v1/productos/DD-1110'],
          ['delete', '/api/v1/productos/DD-1110/existencias'], ['put', '/api/v1/productos/DD-1110/fotos/0'],
          ['get', '/api/v1/sucursales'], ['post', '/api/v1/sucursales'], ['patch', '/api/v1/sucursales/2']]) {
          assert.equal((await anonimo[m](ruta).send({})).status, 401, `${m} ${ruta}`);
        }
      } finally {
        limpiar();
      }
    });
  });
}

/** Directorio de módulos que reexporta los módulos reales (como los _app.js de pruebas/api). */
function modulosReales(lista) {
  const base = new URL('../../src/presentacion/modulos/', import.meta.url);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dd-modulos-crud-pg-'));
  for (const m of lista) {
    for (const archivo of ['rutas.js', 'api.js']) {
      const destino = new URL(`${m}/${archivo}`, base);
      if (!fs.existsSync(destino)) continue;
      fs.mkdirSync(path.join(dir, m), { recursive: true });
      fs.writeFileSync(path.join(dir, m, archivo), `export { default } from '${destino.href}';\nexport * from '${destino.href}';\n`);
    }
  }
  return { directorioModulos: dir, limpiar: () => fs.rmSync(dir, { recursive: true, force: true }) };
}
