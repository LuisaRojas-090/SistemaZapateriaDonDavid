// Autenticación en modo PostgreSQL (dueño: backend/04).
//
//   node --import dotenv/config --test --test-concurrency=1 pruebas/postgres/autenticacion.test.js
//
// 1. Suites de contrato `usuariosClientes` y la parte de sesiones de `sesionesFotos`.
// 2. Escenarios 1, 2, 17 y 20 de la especificación con supertest y la app real (módulos
//    autenticacion, navegacion y dev), con contenedor PostgreSQL.
// 3. Verificaciones de seguridad: persistencia de sesiones y límites tras un "reinicio" (contenedor
//    y pool nuevos sobre la misma base), revocación, bcrypt 12, tiempo constante, fijación de
//    sesión, cookie y ausencia de hashes en las respuestas.
// Sin DATABASE_URL_PRUEBAS se omite.
import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import request from 'supertest';
import usuariosClientes from '../contratos/suites/usuarios-clientes.js';
import { crearApp } from '../../src/app.js';
import { leerEntorno } from '../../src/configuracion/entorno.js';
import { mensaje } from '../../src/dominio/mensajes.js';
import { crearCifrador } from '../../src/seguridad/contrasenas.js';
import { fijarCifrador, generarContrasenaTemporal } from '../../src/aplicacion/casos-uso/autenticacion/index.js';
import { eliminarEmpleado, restablecerContrasena } from '../../src/aplicacion/casos-uso/administracion/empleados.js';
import { cerrarInfraDePrueba } from './infra-de-prueba.js';
import { CONTRASENA, HAY_SUCURSALES_REALES, crearInfraAutenticacion, prepararCuentasDePrueba } from './apoyo-autenticacion.js';

const url = process.env.DATABASE_URL_PRUEBAS;
const MIN = 60 * 1000;
const SECRETO = 's'.repeat(32);
const cifrador4 = crearCifrador({ costo: 4 });

const MODULOS = fileURLToPath(new URL('../../src/presentacion/modulos/', import.meta.url));
const guardias = pathToFileURL(path.join(MODULOS, '..', 'middlewares', 'guardias.js')).href;
const DEMO_API = `import { requiereSesion } from '${guardias}';
export default function (router) { router.get('/demo/sesion', requiereSesion, (req, res) => res.json({ ok: true })); }`;
const DEMO_RUTAS = `import { requierePantalla } from '${guardias}';
export default function (router) {
  router.get('/panel/informes', requierePantalla('informes'), (req, res) => res.send('informes'));
  router.get('/panel/punto-de-venta', requierePantalla('punto-de-venta'), (req, res) => res.send('pos'));
  router.get('/catalogo', (req, res) => res.send('catalogo'));
}`;

function crearReloj() {
  let desfase = 0;
  return { ahora: () => new Date(Date.now() + desfase), avanzar: (ms) => { desfase += ms; } };
}

/** Módulos reales de autenticación + un módulo demo con guardias (como pruebas/api/autenticacion/_app.js). */
function directorioModulos() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dd-modulos-aut-pg-'));
  for (const [modulo, archivo] of [['dev', 'rutas.js'], ['navegacion', 'rutas.js'], ['autenticacion', 'rutas.js'], ['autenticacion', 'api.js']]) {
    fs.mkdirSync(path.join(dir, modulo), { recursive: true });
    const destino = pathToFileURL(path.join(MODULOS, modulo, archivo)).href;
    fs.writeFileSync(path.join(dir, modulo, archivo), `export { default } from '${destino}';\nexport * from '${destino}';\n`);
  }
  fs.mkdirSync(path.join(dir, 'demo'));
  fs.writeFileSync(path.join(dir, 'demo', 'api.js'), DEMO_API);
  fs.writeFileSync(path.join(dir, 'demo', 'rutas.js'), DEMO_RUTAS);
  return dir;
}

/**
 * App real sobre PostgreSQL. `reiniciar: false` = "reinicio del servidor": proceso nuevo (contenedor,
 * pool, almacenes y limitador nuevos) sobre la MISMA base.
 */
async function crearAppPg(t, { reiniciar = true, temporales = false, nodeEnv = 'test' } = {}) {
  const infra = await crearInfraAutenticacion(url, { reiniciar });
  if (reiniciar) await prepararCuentasDePrueba(infra.pool, { temporales });
  const reloj = crearReloj();
  const contenedor = Object.freeze({
    repos: infra.repos,
    unidadDeTrabajo: infra.unidadDeTrabajo,
    almacenFotos: infra.almacenFotos,
    reloj,
    almacenSesiones: infra.almacenSesiones,
    almacenLimites: infra.almacenLimites,
    modo: 'postgres',
    verificarConexion: infra.verificarConexion,
    cerrar: infra.cerrar,
  });
  const entorno = leerEntorno({ NODE_ENV: nodeEnv, SECRETO_SESION: SECRETO, CONTRASENA_SEMILLA: 'x', MODO_DATOS: 'postgres', DATABASE_URL: 'postgres://no-usada/x' });
  const dir = directorioModulos();
  const app = await crearApp({ contenedor, entorno }, { directorioModulos: dir });
  let cerrado = false;
  const cerrar = async () => {
    if (cerrado) return;
    cerrado = true;
    await infra.cerrar();
    fs.rmSync(dir, { recursive: true, force: true });
  };
  t.after(cerrar);
  return { app, contenedor, reloj, pool: infra.pool, cerrar };
}

const cookie = (r, nombre) => (r.headers['set-cookie'] ?? []).find((c) => c.startsWith(`${nombre}=`)) ?? null;
const sid = (c) => c.split(';')[0];
const sinHash = (texto) => !/hashContrasena|hash_contrasena|\$2[aby]\$/.test(typeof texto === 'string' ? texto : JSON.stringify(texto));
const entrar = (agente, usuario, contrasena = CONTRASENA, extra = {}) => agente.post('/api/v1/sesion').send({ usuario, contrasena, ...extra });
const ADMIN = { rol: 'admin', usuario: { id: 1, usuario: 'admin' } };

if (!url) {
  test.skip('Autenticación · postgres (falta DATABASE_URL_PRUEBAS)');
} else {
  after(cerrarInfraDePrueba);
  if (!HAY_SUCURSALES_REALES) console.warn('[autenticacion postgres] repos.sucursales de backend/05 aún no existe: se usa el sustituto de solo lectura de pruebas.');

  // ── 1. Contratos ──────────────────────────────────────────────────────────────────────────
  describe('Contrato · postgres (backend/04)', () => {
    usuariosClientes(() => crearInfraAutenticacion(url));

    test('revocarDeUsuario borra solo las sesiones de ese usuario y devuelve cuántas', async () => {
      const infra = await crearInfraAutenticacion(url);
      try {
        const sess = (id) => JSON.stringify({ cookie: {}, usuario: id === null ? undefined : { id, usuario: `u${id}` } });
        await infra.pool.query(
          `INSERT INTO sesiones (sid, sess, expire) VALUES
             ('a', $1, now() + interval '30 minutes'), ('b', $1, now() - interval '1 minute'),
             ('c', $2, now() + interval '30 minutes'), ('d', $3, now() + interval '30 minutes'), ('e', $4, now() + interval '30 minutes')`,
          [sess(3), sess(2), sess(null), sess(33)],
        );
        assert.equal(await infra.repos.sesiones.revocarDeUsuario(3), 2, 'vigente y vencida');
        assert.equal(await infra.repos.sesiones.revocarDeUsuario('3'), 0);
        assert.equal(await infra.repos.sesiones.revocarDeUsuario(999), 0);
        assert.deepEqual((await infra.pool.query('SELECT sid FROM sesiones ORDER BY sid')).rows.map((r) => r.sid), ['c', 'd', 'e']);
      } finally {
        await infra.cerrar();
      }
    });

    test('clientes: registrar un folio dos veces no lo duplica; quitar folios conserva el orden', async () => {
      const infra = await crearInfraAutenticacion(url);
      try {
        const { repos } = infra;
        const u = await repos.usuarios.crear({ usuario: 'cli2', nombre: 'Cliente Dos', rol: 'cliente', hashContrasena: 'h' });
        await repos.clientes.crear({ usuarioId: u.id, incumplimientos: ['AP-000005'] });
        await repos.clientes.actualizar(u.id, { incumplimientos: ['AP-000005', 'AP-000003', 'AP-000003'] });
        assert.deepEqual([...(await repos.clientes.obtener(u.id)).incumplimientos], ['AP-000005', 'AP-000003']);
        const d = await repos.clientes.actualizar(u.id, { bloqueado: false, incumplimientosBase: 2, motivoBloqueo: '' });
        assert.equal(d.incumplimientosBase, 2);
        assert.deepEqual([...d.incumplimientos], ['AP-000005', 'AP-000003'], 'sin `incumplimientos` el historial no cambia');
        assert.deepEqual([...(await repos.clientes.actualizar(u.id, { incumplimientos: ['AP-000003'] })).incumplimientos], ['AP-000003']);
        await assert.rejects(repos.clientes.crear({ usuarioId: 999999 }), (e) => e.tipo === 'no_encontrado');
        // Usuarios: filtros extremos con la misma semántica que el simulado
        assert.deepEqual(await repos.usuarios.listar({ sucursalId: null }), []);
        assert.deepEqual(await repos.usuarios.listar({ roles: [] }), []);
        assert.equal(await repos.usuarios.obtener('x'), null);
        const cambiado = await repos.usuarios.actualizar(u.id, { nombre: '  Cliente   Dos  Bis ', telefono: '418-111-2233' });
        assert.equal(cambiado.nombre, 'Cliente Dos Bis');
        assert.equal(cambiado.telefono, '4181112233');
      } finally {
        await infra.cerrar();
      }
    });

    test('crear con usuario repetido da M-AUT-03 aunque los demás datos violen otra restricción', async () => {
      const infra = await crearInfraAutenticacion(url);
      try {
        await assert.rejects(infra.repos.usuarios.crear({ usuario: 'ENCARGADO', nombre: 'X', rol: 'vendedor', hashContrasena: 'h' }), (e) => {
          assert.equal(e.tipo, 'conflicto');
          assert.equal(e.campos.usuario, mensaje('M-AUT-03'));
          return true;
        });
      } finally {
        await infra.cerrar();
      }
    });
  });

  // ── 2. Escenarios con supertest ───────────────────────────────────────────────────────────
  describe('Escenarios · postgres', () => {
    test('escenario 1: inicio por rol → pantalla inicial; la sesión queda en la tabla `sesiones` con TTL de 30 min', async (t) => {
      const { app, pool } = await crearAppPg(t);
      const casos = { admin: '/panel/informes', encargado: '/panel/informes', vendedor: '/panel/punto-de-venta', cliente1: '/catalogo' };
      for (const [usuario, ruta] of Object.entries(casos)) {
        const agente = request.agent(app);
        const r = await entrar(agente, usuario);
        assert.equal(r.status, 200, usuario);
        assert.equal(r.body.redireccion, ruta);
        assert.ok(sinHash(r.text));
        assert.equal((await agente.get('/api/v1/sesion')).body.usuario.usuario, usuario);
      }
      const { rows } = await pool.query(`SELECT sess -> 'usuario' ->> 'usuario' AS usuario, extract(epoch FROM expire - now()) AS segundos FROM sesiones`);
      assert.deepEqual(rows.map((f) => f.usuario).sort(), ['admin', 'cliente1', 'encargado', 'vendedor']);
      for (const f of rows) assert.ok(f.segundos > 29 * 60 && f.segundos <= 30 * 60 + 5, `expira en ~30 min (${f.segundos} s)`);
    });

    test('escenario 2: 5 fallidos por IP + usuario → 429 M-AUT-02; página y API comparten el conteo', async (t) => {
      const { app, pool } = await crearAppPg(t);
      for (let i = 1; i <= 5; i += 1) assert.equal((await entrar(request(app), 'Encargado', `mala${i}`)).status, 401, `intento ${i}`);
      const sexto = await entrar(request(app), 'encargado', 'otra');
      assert.equal(sexto.status, 429);
      assert.deepEqual(sexto.body, { error: { tipo: 'demasiadas_peticiones', mensaje: mensaje('M-AUT-02'), campos: {} } });
      assert.equal((await entrar(request(app), 'encargado')).status, 429, 'también con la contraseña correcta');
      const pagina = await request(app).post('/iniciar-sesion').type('form').send({ usuario: 'encargado', contrasena: CONTRASENA });
      assert.match(pagina.text, /Demasiados intentos/);
      assert.equal((await entrar(request(app), 'admin')).status, 200, 'otro usuario desde la misma IP no está bloqueado');
      const { rows } = await pool.query("SELECT clave, intentos FROM limites_intentos WHERE clave LIKE '%|encargado'");
      assert.equal(rows.length, 1);
      assert.ok(rows[0].intentos >= 6);
    });

    test('los inicios correctos no cuentan (decrement) ni dejan intentos en la tabla', async (t) => {
      const { app, pool } = await crearAppPg(t);
      for (let i = 0; i < 7; i += 1) assert.equal((await entrar(request(app), 'admin')).status, 200);
      const { rows } = await pool.query("SELECT intentos FROM limites_intentos WHERE clave LIKE '%|admin'");
      assert.ok(rows.every((f) => f.intentos === 0));
    });

    test('escenario 2 tras reiniciar el servidor: el límite sigue vigente', async (t) => {
      const a = await crearAppPg(t);
      for (let i = 1; i <= 5; i += 1) assert.equal((await entrar(request(a.app), 'vendedor', `mala${i}`)).status, 401);
      await a.cerrar();
      const b = await crearAppPg(t, { reiniciar: false });
      assert.equal((await entrar(request(b.app), 'vendedor')).status, 429, 'el conteo sobrevivió al reinicio');
      assert.equal((await entrar(request(b.app), 'admin')).status, 200);
    });

    test('la sesión sobrevive a un reinicio del servidor', async (t) => {
      const a = await crearAppPg(t);
      const r = await entrar(request(a.app), 'encargado');
      const galleta = sid(cookie(r, 'dd.sid'));
      await a.cerrar();
      const b = await crearAppPg(t, { reiniciar: false });
      const despues = await request(b.app).get('/api/v1/sesion').set('Cookie', galleta);
      assert.equal(despues.status, 200);
      assert.equal(despues.body.usuario.usuario, 'encargado');
    });

    test('escenario 20: 30 min sin actividad → 401 sesion_expirada; con actividad se renueva', async (t) => {
      const { app, reloj } = await crearAppPg(t);
      const agente = request.agent(app);
      await entrar(agente, 'admin');
      reloj.avanzar(29 * MIN);
      assert.equal((await agente.get('/api/v1/sesion')).status, 200);
      reloj.avanzar(29 * MIN);
      assert.equal((await agente.get('/api/v1/sesion')).status, 200, 'renovada');
      reloj.avanzar(31 * MIN);
      const r = await agente.get('/api/v1/sesion');
      assert.equal(r.status, 401);
      assert.deepEqual(r.body, { error: { tipo: 'sesion_expirada', mensaje: mensaje('M-AUT-09'), campos: {} } });
      assert.equal((await agente.get('/api/v1/sesion')).body.error.tipo, 'no_autenticado', 'el aviso sale una vez');
    });

    test('una fila vencida en `sesiones` ya no autentica (expiración del almacén)', async (t) => {
      const { app, pool } = await crearAppPg(t);
      const r = await entrar(request(app), 'admin');
      await pool.query("UPDATE sesiones SET expire = now() - interval '1 second'");
      assert.equal((await request(app).get('/api/v1/sesion').set('Cookie', sid(cookie(r, 'dd.sid')))).status, 401);
    });

    test('escenarios 1 y 17: contraseña temporal → solo /cambiar-contrasena hasta cambiarla; regenera la sesión', async (t) => {
      const { app } = await crearAppPg(t, { temporales: true });
      const agente = request.agent(app);
      const r = await entrar(agente, 'vendedor');
      assert.equal(r.body.redireccion, '/cambiar-contrasena');
      assert.equal((await agente.get('/api/v1/sesion')).status, 403);
      assert.equal((await agente.get('/api/v1/demo/sesion')).status, 403);
      assert.equal((await agente.get('/panel/punto-de-venta')).headers.location, '/cambiar-contrasena');
      assert.equal((await agente.get('/catalogo')).headers.location, '/cambiar-contrasena');
      const cambio = await agente.put('/api/v1/sesion/contrasena').send({ actual: CONTRASENA, nueva: 'nueva123', confirmacion: 'nueva123' });
      assert.equal(cambio.status, 200);
      assert.notEqual(sid(cookie(cambio, 'dd.sid')), sid(cookie(r, 'dd.sid')), 'regenera el id (fijación de sesión)');
      assert.equal((await agente.get('/api/v1/sesion')).body.debeCambiarContrasena, false);
      assert.equal((await agente.get('/panel/punto-de-venta')).status, 200);
      assert.equal((await entrar(request(app), 'vendedor', 'nueva123')).body.debeCambiarContrasena, false);
    });

    test('escenario 17: el admin restablece la contraseña → sesiones revocadas; se entra con la temporal y obliga a cambiarla', async (t) => {
      const { app, contenedor, pool } = await crearAppPg(t);
      const empleado = request.agent(app);
      await entrar(empleado, 'encargado');
      assert.equal((await empleado.get('/api/v1/sesion')).status, 200);
      const { contrasenaTemporal } = await restablecerContrasena(contenedor, ADMIN, { usuario: 'encargado' }, { cifrador: cifrador4 });
      assert.equal((await pool.query("SELECT count(*)::int AS n FROM sesiones WHERE sess -> 'usuario' ->> 'id' = '2'")).rows[0].n, 0);
      assert.equal((await empleado.get('/api/v1/sesion')).status, 401, 'la sesión abierta ya no vale');
      assert.equal((await entrar(request(app), 'encargado')).status, 401, 'la anterior ya no sirve');
      const nuevo = request.agent(app);
      const r = await entrar(nuevo, 'encargado', contrasenaTemporal);
      assert.equal(r.status, 200);
      assert.equal(r.body.redireccion, '/cambiar-contrasena');
      assert.equal((await nuevo.get('/panel/informes')).headers.location, '/cambiar-contrasena');
      // generarContrasenaTemporal (K7/K8) guarda solo el hash
      const g = await generarContrasenaTemporal(contenedor, ADMIN, { usuario: 'cliente1' }, { cifrador: cifrador4 });
      const fila = (await pool.query("SELECT hash_contrasena, contrasena_temporal FROM usuarios WHERE usuario = 'cliente1'")).rows[0];
      assert.equal(fila.contrasena_temporal, true);
      assert.notEqual(fila.hash_contrasena, g.contrasenaTemporal);
      assert.match(fila.hash_contrasena, /^\$2[aby]\$/);
    });

    test('desactivar un empleado (eliminarEmpleado) revoca su sesión abierta; M-AUT-10 al volver a entrar', async (t) => {
      const { app, contenedor, pool } = await crearAppPg(t);
      const vendedor = request.agent(app);
      const otro = request.agent(app);
      await entrar(vendedor, 'vendedor');
      await entrar(otro, 'vendedor');
      const admin = request.agent(app);
      await entrar(admin, 'admin');
      const { sesionesRevocadas } = await eliminarEmpleado(contenedor, ADMIN, { usuario: 'vendedor' });
      assert.equal(sesionesRevocadas, 2);
      assert.equal((await pool.query("SELECT count(*)::int AS n FROM sesiones WHERE sess -> 'usuario' ->> 'id' = '3'")).rows[0].n, 0);
      for (const agente of [vendedor, otro]) assert.equal((await agente.get('/api/v1/sesion')).status, 401);
      assert.equal((await admin.get('/api/v1/sesion')).status, 200, 'las sesiones de otros siguen');
      const r = await entrar(request(app), 'vendedor');
      assert.equal(r.status, 403);
      assert.equal(r.body.error.mensaje, mensaje('M-AUT-10'));
      assert.equal((await entrar(request(app), 'vendedor', 'mala')).status, 401, 'M-AUT-10 solo con la contraseña correcta');
    });

    test('cuenta desactivada directo en la base → su sesión deja de valer en la siguiente petición', async (t) => {
      const { app, pool } = await crearAppPg(t);
      const agente = request.agent(app);
      await entrar(agente, 'cliente1');
      await pool.query("UPDATE usuarios SET activo = false WHERE usuario = 'cliente1'");
      assert.equal((await agente.get('/api/v1/sesion')).status, 401);
    });

    test('registro de cliente (escenario 3) en una transacción: usuario + cliente; repetido → 409 M-AUT-03', async (t) => {
      const { app, pool } = await crearAppPg(t);
      const agente = request.agent(app);
      const r = await agente.post('/api/v1/clientes').send({ nombre: 'Ana López', usuario: 'Ana.Lopez', telefono: '418 123-4567', contrasena: 'secreto' });
      assert.equal(r.status, 201);
      assert.ok(sinHash(r.text));
      const { rows } = await pool.query("SELECT u.usuario, u.telefono, c.bloqueado FROM usuarios u JOIN clientes c ON c.usuario_id = u.id WHERE u.usuario = 'ana.lopez'");
      assert.deepEqual(rows, [{ usuario: 'ana.lopez', telefono: '4181234567', bloqueado: false }]);
      assert.equal((await agente.get('/api/v1/sesion')).body.rol, 'cliente');
      const dup = await request(app).post('/api/v1/clientes').send({ nombre: 'Otra', usuario: 'ANA.LOPEZ', telefono: '4181234567', contrasena: 'secreto' });
      assert.equal(dup.status, 409);
      assert.deepEqual(dup.body.error.campos, { usuario: mensaje('M-AUT-03') });
    });
  });

  // ── 3. Verificaciones de seguridad ────────────────────────────────────────────────────────
  describe('Seguridad · postgres', () => {
    test('fijación de sesión: el id cambia al iniciar sesión; el id anterior queda borrado de la tabla', async (t) => {
      const { app, pool } = await crearAppPg(t);
      const agente = request.agent(app);
      const r1 = await entrar(agente, 'admin');
      const r2 = await entrar(agente, 'admin');
      const s1 = sid(cookie(r1, 'dd.sid'));
      assert.notEqual(sid(cookie(r2, 'dd.sid')), s1);
      assert.equal((await request(app).get('/api/v1/sesion').set('Cookie', s1)).status, 401, 'el id viejo ya no sirve');
      assert.equal((await pool.query('SELECT count(*)::int AS n FROM sesiones')).rows[0].n, 1);
    });

    test('cookie dd.sid HttpOnly, SameSite=Lax, 30 min, sin Secure fuera de producción', async (t) => {
      const { app } = await crearAppPg(t);
      const c = cookie(await entrar(request(app), 'admin'), 'dd.sid');
      assert.match(c, /HttpOnly/);
      assert.match(c, /SameSite=Lax/);
      assert.doesNotMatch(c, /Secure/);
      const expira = new Date(c.match(/Expires=([^;]+)/)[1]).getTime();
      assert.ok(Math.abs(expira - Date.now() - 30 * MIN) < 5000);
    });

    test('cerrar sesión borra la fila de `sesiones`', async (t) => {
      const { app, pool } = await crearAppPg(t);
      const agente = request.agent(app);
      await entrar(agente, 'vendedor');
      assert.equal((await pool.query('SELECT count(*)::int AS n FROM sesiones')).rows[0].n, 1);
      assert.equal((await agente.delete('/api/v1/sesion')).status, 204);
      assert.equal((await pool.query('SELECT count(*)::int AS n FROM sesiones')).rows[0].n, 0);
    });

    test('ninguna respuesta incluye hashes ni datos de otras cuentas; la tabla `sesiones` no guarda el hash', async (t) => {
      const { app, pool } = await crearAppPg(t);
      const agente = request.agent(app);
      const respuestas = [
        await entrar(agente, 'cliente1'),
        await agente.get('/api/v1/sesion'),
        await request(app).post('/api/v1/clientes').send({ nombre: 'Luis Pérez', usuario: 'luis', telefono: '4181112233', contrasena: 'secreto' }),
        await entrar(request(app), 'admin', 'mala'),
        await entrar(request(app), 'noexiste', 'mala'),
        await agente.get('/catalogo'),
      ];
      for (const r of respuestas) {
        assert.ok(sinHash(r.text), r.req.path);
        assert.doesNotMatch(r.text, /"usuario":"(admin|encargado|vendedor|inactivo)"/);
      }
      const { rows } = await pool.query('SELECT sess::text AS s FROM sesiones');
      for (const f of rows) assert.ok(sinHash(f.s), 'el JSON de la sesión no contiene el hash');
    });

    test('tiempo similar para usuario inexistente y contraseña incorrecta (hash fijo del mismo costo)', async (t) => {
      const { app, pool } = await crearAppPg(t);
      // Costo 10 para que bcrypt domine el tiempo (con 4 dominaría el ruido de la red local).
      const c10 = crearCifrador({ costo: 10 });
      fijarCifrador(c10);
      t.after(() => fijarCifrador(cifrador4));
      await pool.query("UPDATE usuarios SET hash_contrasena = $1 WHERE usuario = 'admin'", [await c10.cifrar(CONTRASENA)]);
      await c10.hashFijo();
      const medir = async (usuario) => {
        const inicio = process.hrtime.bigint();
        const r = await entrar(request(app), usuario, 'incorrecta');
        assert.equal(r.status, 401);
        return Number(process.hrtime.bigint() - inicio) / 1e6;
      };
      const inexistente = [];
      const incorrecta = [];
      for (let i = 0; i < 4; i += 1) {
        // Usuarios distintos por vuelta para no tocar el límite de 5 intentos.
        inexistente.push(await medir(`nadie${i}`), await medir(`nadie${i}b`));
        await pool.query('DELETE FROM limites_intentos');
        incorrecta.push(await medir('admin'), await medir('admin'));
        await pool.query('DELETE FROM limites_intentos');
      }
      const mediana = (l) => [...l].sort((a, b) => a - b)[Math.floor(l.length / 2)];
      const [a, b] = [mediana(inexistente), mediana(incorrecta)];
      t.diagnostic(`mediana inexistente ${a.toFixed(1)} ms · contraseña incorrecta ${b.toFixed(1)} ms`);
      assert.ok(Math.abs(a - b) / Math.max(a, b) < 0.35, `diferencia grande: ${a.toFixed(1)} vs ${b.toFixed(1)} ms`);
    });

    test('producción: cookie Secure detrás del proxy y contraseñas nuevas con bcrypt costo 12', async (t) => {
      const { app, pool } = await crearAppPg(t, { nodeEnv: 'production' });
      t.after(() => fijarCifrador(cifrador4));
      const r = await request(app)
        .post('/api/v1/clientes')
        .set('X-Forwarded-Proto', 'https')
        .send({ nombre: 'Rosa Díaz', usuario: 'rosa', telefono: '4181112233', contrasena: 'secreto' });
      assert.equal(r.status, 201);
      const c = cookie(r, 'dd.sid');
      assert.match(c, /Secure/);
      assert.match(c, /HttpOnly/);
      assert.match(c, /SameSite=Lax/);
      const { rows } = await pool.query("SELECT hash_contrasena FROM usuarios WHERE usuario = 'rosa'");
      assert.match(rows[0].hash_contrasena, /^\$2b\$12\$/);
      assert.ok(sinHash(r.text));
    });
  });
}
