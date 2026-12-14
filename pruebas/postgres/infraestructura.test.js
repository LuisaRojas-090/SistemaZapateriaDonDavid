// Pruebas de la infraestructura PostgreSQL de backend/02: pool, unidad de trabajo, traducción de
// errores, ejecutor de migraciones e índice. Usan tablas propias en esquemas aparte
// (`arq_uow`, `arq_migrar`) que se crean y se borran aquí; no dependen de los repositorios.
//
//   npm run test:infra:postgres      (DATABASE_URL_PRUEBAS en .env; sin ella se omiten las de base)
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ErrorConflicto, esErrorNegocio } from '../../src/dominio/errores.js';
import { mensaje } from '../../src/dominio/mensajes.js';
import { crearPool, verificarConexion, cerrarPool } from '../../src/infraestructura/postgres/pool.js';
import { crearUnidadDeTrabajo } from '../../src/infraestructura/postgres/unidad-de-trabajo.js';
import { ErrorBaseDatos, traducirError } from '../../src/infraestructura/postgres/errores.js';
import { aCentavos, aPesos, consultar, consultarUno, filaACamel } from '../../src/infraestructura/postgres/repositorios/_comun.js';
import { crearInfraestructura, cargarFabricas } from '../../src/infraestructura/postgres/index.js';
import { ErrorMigracion, migrar, sumaVerificacion } from '../../db/migrar.js';
import { validarUrlDePruebas } from './infra-de-prueba.js';
import { faltantes } from '../../src/aplicacion/puertos/index.js';
import { crearContenedor } from '../../src/configuracion/contenedor.js';
import { leerEntorno } from '../../src/configuracion/entorno.js';

const url = process.env.DATABASE_URL_PRUEBAS;
const conBase = { skip: url ? false : 'falta DATABASE_URL_PRUEBAS' };
const silencio = { log() {}, warn() {}, error() {} };

// ── Sin base de datos ───────────────────────────────────────────────────────────────────────
describe('Utilidades (sin base)', () => {
  test('dinero: pesos ↔ centavos sin errores de punto flotante', () => {
    assert.equal(aCentavos(1299.5), 129950);
    assert.equal(aCentavos(0.1 + 0.2), 30);
    assert.equal(aCentavos(1.005), 101);
    assert.equal(aPesos(129950), 1299.5);
    assert.equal(aPesos(null), null);
  });

  test('filas snake_case → camelCase', () => {
    assert.deepEqual(filaACamel({ sucursal_id: 1, creado_en: 'x', sku: 'A' }), { sucursalId: 1, creadoEn: 'x', sku: 'A' });
  });

  test('la URL de pruebas se rechaza si es la de desarrollo o no parece de pruebas', () => {
    assert.throws(() => validarUrlDePruebas('postgres://u:c@h/zapateria', {}), /prueba/);
    assert.throws(() => validarUrlDePruebas('postgres://u:c@h/zapateria_pruebas', { DATABASE_URL: 'postgres://u:c@h/zapateria_pruebas' }), /igual/);
    assert.throws(() => validarUrlDePruebas('postgres://u:c@h/x_test', { NODE_ENV: 'production' }), /production/);
    assert.doesNotThrow(() => validarUrlDePruebas('postgres://u:c@h/zapateria_pruebas', {}));
  });

  test('las migraciones ignoran CRLF vs LF en la suma de verificación', () => {
    assert.equal(sumaVerificacion('SELECT 1;\r\nSELECT 2;\r\n'), sumaVerificacion('SELECT 1;\nSELECT 2;\n'));
  });

  test('crearPool exige DATABASE_URL con un mensaje claro', () => {
    assert.throws(() => crearPool(''), /DATABASE_URL/);
  });
});

// ── Con base de datos ───────────────────────────────────────────────────────────────────────
describe('Infraestructura PostgreSQL (backend/02)', conBase, () => {
  /** @type {import('pg').Pool} */
  let pool;

  before(async () => {
    validarUrlDePruebas(url);
    pool = crearPool(url, { max: 5 });
    await pool.query('DROP SCHEMA IF EXISTS arq_uow CASCADE');
    await pool.query(`
      CREATE SCHEMA arq_uow;
      CREATE TABLE arq_uow.existencias (id int PRIMARY KEY, pares int NOT NULL CONSTRAINT existencias_pares_check CHECK (pares >= 0));
      CREATE TABLE arq_uow.folios (tipo text PRIMARY KEY, ultimo int NOT NULL);
      CREATE TABLE arq_uow.bitacora (id serial PRIMARY KEY, texto text NOT NULL);
      CREATE TABLE arq_uow.usuarios (id int PRIMARY KEY, usuario text NOT NULL CONSTRAINT usuarios_usuario_key UNIQUE);
      CREATE TABLE arq_uow.ventas (folio text PRIMARY KEY, usuario_id int NOT NULL REFERENCES arq_uow.usuarios(id));
      CREATE TABLE arq_uow.montos (id int PRIMARY KEY, total_centavos bigint NOT NULL, promedio numeric(12,2));
    `);
  });

  after(async () => {
    await pool?.query('DROP SCHEMA IF EXISTS arq_uow CASCADE');
    await pool?.query('DROP SCHEMA IF EXISTS arq_migrar CASCADE');
    await cerrarPool(pool);
  });

  /** Mini repositorios de prueba con la misma firma que los reales: (ejecutor, contexto). */
  const crearRepos = (ejecutor, contexto) => ({
    contexto,
    async siguienteFolio() {
      const f = await consultarUno(ejecutor, 'UPDATE arq_uow.folios SET ultimo = ultimo + 1 WHERE tipo = $1 RETURNING ultimo', ['V']);
      return f.ultimo;
    },
    async descontar(id, pares) {
      const f = await consultarUno(ejecutor, 'UPDATE arq_uow.existencias SET pares = pares - $2 WHERE id = $1 AND pares >= $2 RETURNING pares', [id, pares]);
      if (!f) throw new ErrorConflicto('No hay existencia suficiente.');
      return f.pares;
    },
    async registrar(texto) {
      await consultar(ejecutor, 'INSERT INTO arq_uow.bitacora (texto) VALUES ($1)', [texto]);
    },
    async esperar(segundos) {
      await consultar(ejecutor, 'SELECT pg_sleep($1)', [segundos]);
    },
  });

  const estado = async () => ({
    pares: (await pool.query('SELECT pares FROM arq_uow.existencias WHERE id = 1')).rows[0].pares,
    folio: (await pool.query("SELECT ultimo FROM arq_uow.folios WHERE tipo = 'V'")).rows[0].ultimo,
    bitacora: (await pool.query('SELECT count(*) AS n FROM arq_uow.bitacora')).rows[0].n,
  });

  const reiniciar = async (pares = 3) => {
    await pool.query(`TRUNCATE arq_uow.existencias, arq_uow.folios, arq_uow.bitacora, arq_uow.ventas, arq_uow.usuarios RESTART IDENTITY`);
    await pool.query('INSERT INTO arq_uow.existencias VALUES (1, $1)', [pares]);
    await pool.query("INSERT INTO arq_uow.folios VALUES ('V', 0)");
  };

  describe('Pool', () => {
    test('verificarConexion responde true', async () => {
      assert.equal(await verificarConexion(pool), true);
    });

    test('verificarConexion responde false (sin lanzar) si la base no está disponible', async () => {
      const caido = crearPool('postgres://nadie:nada@127.0.0.1:1/ninguna', { alErrorInactivo() {} });
      assert.equal(await verificarConexion(caido), false);
      await cerrarPool(caido);
    });

    test('sesión en UTC, statement_timeout de 10 s y UTF-8', async () => {
      const { rows } = await pool.query("SELECT current_setting('TimeZone') AS tz, current_setting('statement_timeout') AS st, current_setting('client_encoding') AS enc");
      assert.deepEqual(rows[0], { tz: 'UTC', st: '10s', enc: 'UTF8' });
    });

    test('bigint y numeric llegan como número; timestamptz como Date', async () => {
      const { rows } = await pool.query("SELECT count(*) AS n, 129950::bigint AS c, 12.5::numeric AS p, now() AS f");
      assert.equal(typeof rows[0].n, 'number');
      assert.equal(rows[0].c, 129950);
      assert.equal(rows[0].p, 12.5);
      assert.ok(rows[0].f instanceof Date);
    });

    test('cerrarPool es seguro de llamar dos veces', async () => {
      const otro = crearPool(url, { max: 1 });
      await verificarConexion(otro);
      await cerrarPool(otro);
      await cerrarPool(otro);
    });
  });

  describe('Unidad de trabajo', () => {
    const uow = () => crearUnidadDeTrabajo({ pool, crearRepos, registro: silencio });

    test('confirma todo y devuelve el resultado; los repos van ligados a la transacción', async () => {
      await reiniciar();
      const r = await uow().ejecutar(async (tx) => {
        assert.deepEqual(tx.contexto, { enTransaccion: true, paraActualizar: ' FOR UPDATE' });
        const folio = await tx.siguienteFolio();
        await tx.descontar(1, 1);
        await tx.registrar('Venta');
        return folio;
      });
      assert.equal(r, 1);
      assert.deepEqual(await estado(), { pares: 2, folio: 1, bitacora: 1 });
    });

    test('si falla la ÚLTIMA operación se revierte todo (folio, existencia, bitácora)', async () => {
      await reiniciar();
      await assert.rejects(
        uow().ejecutar(async (tx) => {
          await tx.siguienteFolio();
          await tx.descontar(1, 2);
          await tx.registrar('Venta');
          await tx.descontar(1, 5); // no alcanza → ErrorConflicto
        }),
        (e) => e.tipo === 'conflicto',
      );
      assert.deepEqual(await estado(), { pares: 3, folio: 0, bitacora: 0 });
    });

    test('un error que no es de negocio también revierte y se relanza igual', async () => {
      await reiniciar();
      const falla = new Error('falla');
      await assert.rejects(
        uow().ejecutar(async (tx) => {
          await tx.descontar(1, 1);
          throw falla;
        }),
        (e) => e === falla,
      );
      assert.equal((await estado()).pares, 3);
    });

    test('un error de PostgreSQL a mitad se traduce y revierte (CHECK → conflicto)', async () => {
      await reiniciar();
      await assert.rejects(
        uow().ejecutar(async (tx) => {
          await tx.registrar('antes');
          await consultar(pool, 'SELECT 1'); // otra conexión: no rompe la transacción
          await tx.descontar(1, 1);
          throw traducirError(Object.assign(new Error('raw'), { code: '23514', severity: 'ERROR', constraint: 'existencias_pares_check' }));
        }),
        (e) => e.tipo === 'conflicto' && !/raw/.test(e.message),
      );
      assert.deepEqual(await estado(), { pares: 3, folio: 0, bitacora: 0 });
    });

    test('una unidad anidada reutiliza la externa y se revierte con ella', async () => {
      await reiniciar();
      const u = uow();
      await assert.rejects(
        u.ejecutar(async (tx) => {
          await u.ejecutar(async (tx2) => {
            assert.equal(u.enTransaccion(), true);
            await tx2.descontar(1, 1);
          });
          // La anidada no confirmó por su cuenta: la externa todavía ve su propio cambio…
          assert.equal((await consultarUno(pool, 'SELECT pares FROM arq_uow.existencias WHERE id = 1')).pares, 3, 'otra conexión no ve cambios a medias');
          await tx.registrar('x');
          throw new Error('falla externa');
        }),
        /falla externa/,
      );
      assert.equal(u.enTransaccion(), false);
      assert.deepEqual(await estado(), { pares: 3, folio: 0, bitacora: 0 });
    });

    test('dos unidades simultáneas por el último par: una se aplica, la otra recibe conflicto', async () => {
      await reiniciar(1);
      const u = uow();
      const vender = () =>
        u.ejecutar(async (tx) => {
          const folio = await tx.siguienteFolio();
          await tx.descontar(1, 1);
          await tx.esperar(0.15); // mantiene el bloqueo para forzar el cruce
          await tx.registrar(`V-${folio}`);
          return folio;
        });
      const r = await Promise.allSettled([vender(), vender()]);
      assert.equal(r.filter((x) => x.status === 'fulfilled').length, 1);
      assert.equal(r.find((x) => x.status === 'rejected').reason.tipo, 'conflicto');
      assert.deepEqual(await estado(), { pares: 0, folio: 1, bitacora: 1 }, 'folio sin huecos');
    });

    test('reintenta UNA vez ante 40001 y luego confirma', async () => {
      await reiniciar();
      let intentos = 0;
      const r = await uow().ejecutar(async (tx) => {
        intentos += 1;
        await tx.registrar(`intento ${intentos}`);
        if (intentos === 1) {
          await consultar(pool, "DO $$ BEGIN RAISE EXCEPTION 'conflicto de serialización' USING ERRCODE = '40001'; END $$");
        }
        return intentos;
      });
      assert.equal(r, 2);
      assert.equal((await estado()).bitacora, 1, 'el primer intento se revirtió');
    });

    test('si el reintento también falla por 40P01 se rinde con error interno (M-GEN-06), sin texto de PostgreSQL', async () => {
      await reiniciar();
      let intentos = 0;
      await assert.rejects(
        uow().ejecutar(async () => {
          intentos += 1;
          await consultar(pool, "DO $$ BEGIN RAISE EXCEPTION 'interbloqueo secreto' USING ERRCODE = '40P01'; END $$");
        }),
        (e) => e instanceof ErrorBaseDatos && e.tipo === 'interno' && e.message === mensaje('M-GEN-06') && !esErrorNegocio(e),
      );
      assert.equal(intentos, 2);
    });

    test('sin conexión: error interno (no de negocio) y no queda nada colgado', async () => {
      const caido = crearPool('postgres://nadie:nada@127.0.0.1:1/ninguna', { alErrorInactivo() {} });
      const u = crearUnidadDeTrabajo({ pool: caido, crearRepos, registro: silencio });
      await assert.rejects(u.ejecutar(async () => 1), (e) => e instanceof ErrorBaseDatos && e.tipo === 'interno');
      await cerrarPool(caido);
    });
  });

  describe('Traducción de errores reales', () => {
    before(() => reiniciar());

    test('23505 en usuarios_usuario_key → ErrorConflicto con campos.usuario (M-AUT-03)', async () => {
      await pool.query("INSERT INTO arq_uow.usuarios VALUES (1, 'ana')");
      await assert.rejects(consultar(pool, "INSERT INTO arq_uow.usuarios VALUES (2, 'ana')"), (e) => {
        assert.equal(e.tipo, 'conflicto');
        assert.equal(e.codigo, 'M-AUT-03');
        assert.deepEqual(e.campos, { usuario: mensaje('M-AUT-03') });
        assert.doesNotMatch(JSON.stringify(e.aJSON()), /duplicate|llave|key/i);
        assert.equal(e.cause.code, '23505', 'el original queda solo para la consola');
        return true;
      });
    });

    test('23505 en una llave primaria de folio → conflicto con el folio', async () => {
      await pool.query("INSERT INTO arq_uow.ventas VALUES ('V-000001', 1)");
      await assert.rejects(consultar(pool, "INSERT INTO arq_uow.ventas VALUES ('V-000001', 1)"), (e) => e.tipo === 'conflicto' && e.message === 'El folio V-000001 ya existe.');
    });

    test('23503 al insertar con referencia inexistente → no encontrado; al borrar algo en uso → conflicto', async () => {
      await assert.rejects(consultar(pool, "INSERT INTO arq_uow.ventas VALUES ('V-000002', 99)"), (e) => e.tipo === 'no_encontrado' && e.codigo === 'M-GEN-09');
      await assert.rejects(consultar(pool, 'DELETE FROM arq_uow.usuarios WHERE id = 1'), (e) => e.tipo === 'conflicto');
    });

    test('23514 (CHECK) → conflicto', async () => {
      await assert.rejects(consultar(pool, 'UPDATE arq_uow.existencias SET pares = -1 WHERE id = 1'), (e) => e.tipo === 'conflicto' && e.message === 'No hay existencia suficiente.');
    });

    test('23502 (NOT NULL) → validación con el campo en camelCase', async () => {
      await assert.rejects(consultar(pool, 'INSERT INTO arq_uow.montos (id, total_centavos) VALUES (1, NULL)'), (e) => e.tipo === 'validacion' && 'totalCentavos' in e.campos);
    });

    test('SQL inválido o tabla inexistente → error interno sin el texto original', async () => {
      await assert.rejects(consultar(pool, 'SELECT * FROM arq_uow.no_existe'), (e) => e instanceof ErrorBaseDatos && !/no_existe/.test(e.message));
    });

    test('los errores del dominio y de programación pasan tal cual', () => {
      const negocio = new ErrorConflicto('x');
      const tipo = new TypeError('y');
      assert.equal(traducirError(negocio), negocio);
      assert.equal(traducirError(tipo), tipo);
    });
  });

  describe('Ejecutor de migraciones', () => {
    const carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'dd-migraciones-'));
    const escribir = (nombre, sql) => fs.writeFileSync(path.join(carpeta, nombre), sql);
    let cliente;

    before(async () => {
      await pool.query('DROP SCHEMA IF EXISTS arq_migrar CASCADE; CREATE SCHEMA arq_migrar');
      cliente = await pool.connect();
      await cliente.query('SET search_path TO arq_migrar'); // tabla `migraciones` y ejemplos aislados
      escribir('0001_ejemplo.sql', 'CREATE TABLE ejemplo (id serial PRIMARY KEY, nombre text NOT NULL);\r\n');
      escribir('0002_ejemplo_datos.sql', "INSERT INTO ejemplo (nombre) VALUES ('uno'), ('dos');\n");
    });

    after(() => {
      cliente?.release();
      fs.rmSync(carpeta, { recursive: true, force: true });
    });

    const correr = (extra = {}) => migrar({ cliente, carpeta, registro: silencio, ...extra });

    test('aplica en orden y registra nombre, fecha y suma', async () => {
      const r = await correr();
      assert.deepEqual(r.aplicadas, ['0001_ejemplo.sql', '0002_ejemplo_datos.sql']);
      const { rows } = await cliente.query('SELECT nombre, aplicada_en, suma_verificacion FROM migraciones ORDER BY nombre');
      assert.equal(rows.length, 2);
      assert.ok(rows[0].aplicada_en instanceof Date);
      assert.match(rows[0].suma_verificacion, /^[0-9a-f]{64}$/);
    });

    test('es idempotente: la segunda vez no aplica nada ni duplica datos', async () => {
      const r = await correr();
      assert.deepEqual(r.aplicadas, []);
      assert.equal(r.yaAplicadas.length, 2);
      assert.equal((await cliente.query('SELECT count(*)::int AS n FROM ejemplo')).rows[0].n, 2);
    });

    test('--estado lista pendientes sin aplicarlas', async () => {
      escribir('0003_columna.sql', 'ALTER TABLE ejemplo ADD COLUMN activo boolean NOT NULL DEFAULT true;');
      const r = await correr({ soloEstado: true });
      assert.deepEqual(r.pendientes, ['0003_columna.sql']);
      assert.equal((await cliente.query("SELECT count(*)::int AS n FROM information_schema.columns WHERE table_schema = 'arq_migrar' AND column_name = 'activo'")).rows[0].n, 0);
    });

    test('una migración que falla no deja nada de ese archivo ni se registra', async () => {
      escribir('0004_rota.sql', 'CREATE TABLE a_medias (id int); SELECT * FROM tabla_que_no_existe;');
      await assert.rejects(correr(), (e) => e instanceof ErrorMigracion && /0004_rota\.sql/.test(e.message));
      const { rows } = await cliente.query("SELECT to_regclass('arq_migrar.a_medias') AS t, (SELECT count(*)::int FROM migraciones) AS n");
      assert.deepEqual(rows[0], { t: null, n: 3 }, '0003 sí quedó; 0004 no');
      fs.rmSync(path.join(carpeta, '0004_rota.sql'));
    });

    test('se niega a continuar si una migración aplicada cambió', async () => {
      escribir('0001_ejemplo.sql', 'CREATE TABLE ejemplo (id bigserial PRIMARY KEY);\n');
      escribir('0005_nueva.sql', 'SELECT 1;');
      await assert.rejects(correr(), (e) => e instanceof ErrorMigracion && /0001_ejemplo\.sql cambió/.test(e.message));
      assert.equal((await cliente.query('SELECT count(*)::int AS n FROM migraciones')).rows[0].n, 3, '0005 no se aplicó');
    });

    test('rechaza nombres inválidos, números repetidos y archivos aplicados que desaparecen', async () => {
      escribir('0001_ejemplo.sql', 'CREATE TABLE ejemplo (id serial PRIMARY KEY, nombre text NOT NULL);\n'); // restaurada (LF)
      fs.rmSync(path.join(carpeta, '0005_nueva.sql'));
      escribir('6_mal.sql', 'SELECT 1;');
      await assert.rejects(correr(), /Nombre de migración inválido/);
      fs.rmSync(path.join(carpeta, '6_mal.sql'));
      escribir('0003_otra.sql', 'SELECT 1;');
      await assert.rejects(correr(), /dos migraciones con el número 0003/);
      fs.rmSync(path.join(carpeta, '0003_otra.sql'));
      fs.renameSync(path.join(carpeta, '0002_ejemplo_datos.sql'), path.join(carpeta, 'x.txt'));
      await assert.rejects(correr(), /0002_ejemplo_datos\.sql está aplicada pero su archivo ya no existe/);
      fs.renameSync(path.join(carpeta, 'x.txt'), path.join(carpeta, '0002_ejemplo_datos.sql'));
      assert.deepEqual((await correr()).aplicadas, [], 'restaurado (CRLF→LF no cuenta como cambio): todo al día');
    });
  });

  describe('Índice y contenedor', () => {
    test('crearInfraestructura entrega la misma forma que el simulado y pasa faltantes()', async () => {
      const infra = await crearInfraestructura({ databaseUrl: url, rutaFotos: os.tmpdir(), registro: silencio });
      try {
        assert.deepEqual(faltantes(infra), []);
        assert.equal(infra.modo, 'postgres');
        for (const clave of ['repos', 'unidadDeTrabajo', 'almacenFotos', 'almacenSesiones', 'verificarConexion', 'cerrar']) assert.ok(clave in infra, clave);
        assert.equal(Object.keys(infra.repos).length, 14);
        assert.equal(await infra.verificarConexion(), true);
        assert.equal(infra.repos.movimientos.actualizar, undefined);
      } finally {
        await infra.cerrar();
        await infra.cerrar(); // idempotente
      }
      assert.equal(await infra.verificarConexion(), false, 'después de cerrar ya no hay conexión');
    });

    test('un repositorio aún no implementado falla con "No implementado: repos.<puerto>.<método> (backend/NN)"', async (t) => {
      const { pendientes } = await cargarFabricas();
      if (!pendientes.length) return t.skip('todos los repositorios ya están implementados');
      const puerto = pendientes[0].match(/^repos\.(\w+)/)[1];
      const infra = await crearInfraestructura({ databaseUrl: url, rutaFotos: os.tmpdir(), registro: silencio });
      try {
        const metodo = Object.keys(infra.repos[puerto])[0];
        await assert.rejects(infra.repos[puerto][metodo](), new RegExp(`^Error: No implementado: repos\\.${puerto}\\.${metodo} \\(backend/0\\d\\)$`));
      } finally {
        await infra.cerrar();
      }
    });

    test('MODO_DATOS=postgres: el contenedor arranca con el índice PostgreSQL', async () => {
      const entorno = leerEntorno({ MODO_DATOS: 'postgres', DATABASE_URL: url, NODE_ENV: 'test' });
      const contenedor = await crearContenedor(entorno);
      try {
        assert.equal(contenedor.modo, 'postgres');
        assert.equal(await contenedor.verificarConexion(), true);
        assert.equal(contenedor.pool, undefined, 'el pool no se expone a la aplicación');
      } finally {
        await contenedor.cerrar();
      }
    });
  });
});
