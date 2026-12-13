// API de sesión y cuentas (docs/contratos/api.md §4.1) con supertest.
// Escenarios 1, 2, 3 (API), 17 (inicio con temporal) y 20 de la §15.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { mensaje } from '../../../src/dominio/mensajes.js';
import { generarContrasenaTemporal } from '../../../src/aplicacion/casos-uso/autenticacion/index.js';
import { CONTRASENA, cifrador } from '../../unitarias/autenticacion/_infra.js';
import { cookie, crearAppDePrueba, sinHash } from './_app.js';

const MIN = 60 * 1000;

async function preparar(t, opciones) {
  const p = await crearAppDePrueba(opciones);
  t.after(p.limpiar);
  return p;
}

const entrar = (agente, usuario, contrasena = CONTRASENA, extra = {}) => agente.post('/api/v1/sesion').send({ usuario, contrasena, ...extra });

test('POST /sesion: éxito por rol → redirección a su pantalla inicial (escenario 1)', async (t) => {
  const { app } = await preparar(t);
  const casos = { admin: '/panel/informes', encargado: '/panel/informes', vendedor: '/panel/punto-de-venta', cliente1: '/catalogo' };
  for (const [usuario, ruta] of Object.entries(casos)) {
    const r = await entrar(request(app), usuario);
    assert.equal(r.status, 200, usuario);
    assert.equal(r.body.redireccion, ruta);
    assert.equal(r.body.rol, r.body.usuario.rol);
    assert.equal(r.body.debeCambiarContrasena, false);
    assert.ok(sinHash(r.body));
  }
});

test('POST /sesion: cookie dd.sid HttpOnly, SameSite=Lax, 30 min; el id cambia al entrar (6.20)', async (t) => {
  const { app } = await preparar(t);
  const agente = request.agent(app);
  const anon = await agente.get('/api/v1/salud');
  assert.equal(cookie(anon, 'dd.sid'), null, 'sin sesión no se crea cookie');
  const r1 = await entrar(agente, 'admin');
  const c1 = cookie(r1, 'dd.sid');
  assert.match(c1, /HttpOnly/);
  assert.match(c1, /SameSite=Lax/);
  assert.doesNotMatch(c1, /Secure/);
  const expira = new Date(c1.match(/Expires=([^;]+)/)[1]).getTime();
  assert.ok(Math.abs(expira - Date.now() - 30 * MIN) < 5000, 'expira en 30 min');
  const r2 = await entrar(agente, 'admin');
  const id = (c) => c.split(';')[0];
  assert.notEqual(id(cookie(r2, 'dd.sid')), id(c1), 'regenera el identificador');
});

test('POST /sesion: inexistente y contraseña mala → 401 con el MISMO cuerpo (M-AUT-01)', async (t) => {
  const { app } = await preparar(t);
  const a = await entrar(request(app), 'noexiste', 'loquesea');
  const b = await entrar(request(app), 'admin', 'incorrecta');
  assert.equal(a.status, 401);
  assert.equal(b.status, 401);
  assert.deepEqual(a.body, b.body);
  assert.deepEqual(a.body, { error: { tipo: 'no_autenticado', mensaje: mensaje('M-AUT-01'), campos: {} } });
});

test('POST /sesion: F1 inválido → 400 con todos los campos', async (t) => {
  const { app } = await preparar(t);
  const r = await request(app).post('/api/v1/sesion').send({ usuario: 'a' });
  assert.equal(r.status, 400);
  assert.equal(r.body.error.tipo, 'validacion');
  assert.deepEqual(Object.keys(r.body.error.campos).sort(), ['contrasena', 'usuario']);
});

test('POST /sesion: cuenta desactivada → 403 M-AUT-10', async (t) => {
  const { app } = await preparar(t);
  const r = await entrar(request(app), 'inactivo');
  assert.equal(r.status, 403);
  assert.equal(r.body.error.mensaje, mensaje('M-AUT-10'));
});

test('POST /sesion: 5 intentos fallidos por IP + usuario en 15 min → 429 M-AUT-02 (escenario 2)', async (t) => {
  const { app } = await preparar(t);
  for (let i = 1; i <= 5; i += 1) {
    const r = await entrar(request(app), 'Encargado', `mala${i}`);
    assert.equal(r.status, 401, `intento ${i}`);
  }
  const sexto = await entrar(request(app), 'encargado', 'otra');
  assert.equal(sexto.status, 429);
  assert.deepEqual(sexto.body, { error: { tipo: 'demasiadas_peticiones', mensaje: mensaje('M-AUT-02'), campos: {} } });
  // También bloquea la contraseña correcta mientras dura la ventana
  assert.equal((await entrar(request(app), 'encargado')).status, 429);
  // La página comparte el mismo conteo
  const pagina = await request(app).post('/iniciar-sesion').type('form').send({ usuario: 'encargado', contrasena: CONTRASENA });
  assert.equal(pagina.status, 200);
  assert.match(pagina.text, /Demasiados intentos/);
  // Otro usuario desde la misma IP no está bloqueado (D-05)
  assert.equal((await entrar(request(app), 'admin')).status, 200);
});

test('P6: los fallos en la página también cuentan (responde 200 pero marca el intento fallido)', async (t) => {
  const { app } = await preparar(t);
  for (let i = 1; i <= 5; i += 1) {
    const r = await request(app).post('/iniciar-sesion').type('form').send({ usuario: 'admin', contrasena: 'mala' + i });
    assert.match(r.text, new RegExp(mensaje('M-AUT-01')), 'intento ' + i);
  }
  const sexto = await request(app).post('/iniciar-sesion').type('form').send({ usuario: 'admin', contrasena: CONTRASENA });
  assert.match(sexto.text, new RegExp(mensaje('M-AUT-02')));
  assert.equal((await entrar(request(app), 'admin')).status, 429, 'la API comparte el conteo');
});

test('POST /sesion: los inicios correctos no cuentan como intentos', async (t) => {
  const { app } = await preparar(t);
  for (let i = 0; i < 7; i += 1) assert.equal((await entrar(request(app), 'admin')).status, 200);
});

test('POST /sesion: `siguiente` externo nunca se usa como redirección', async (t) => {
  const { app } = await preparar(t);
  for (const siguiente of ['https://malo.example', '//malo.example', '/\\malo.example', 'javascript:alert(1)']) {
    const r = await entrar(request(app), 'cliente1', CONTRASENA, { siguiente });
    assert.equal(r.body.redireccion, '/catalogo', siguiente);
  }
  const r = await entrar(request(app), 'cliente1', CONTRASENA, { siguiente: '/producto/DD-1110?suc=3' });
  assert.equal(r.body.redireccion, '/producto/DD-1110?suc=3');
});

test('GET /sesion: sin sesión 401; con sesión la forma "Sesion" sin hash', async (t) => {
  const { app } = await preparar(t);
  assert.equal((await request(app).get('/api/v1/sesion')).status, 401);
  const agente = request.agent(app);
  await entrar(agente, 'encargado');
  const r = await agente.get('/api/v1/sesion');
  assert.equal(r.status, 200);
  assert.equal(r.body.usuario.usuario, 'encargado');
  assert.equal(r.body.sucursalTrabajo.nombre, 'Don David');
  assert.deepEqual(r.body.pantallas.map((p) => p.clave), ['informes', 'inventario', 'punto-de-venta', 'apartados', 'movimientos', 'traspasos']);
  assert.equal(r.body.pantallaInicial, '/panel/informes');
  assert.ok(sinHash(r.body));
});

test('DELETE /sesion: 204 y la sesión deja de existir', async (t) => {
  const { app } = await preparar(t);
  const agente = request.agent(app);
  await entrar(agente, 'vendedor');
  const r = await agente.delete('/api/v1/sesion');
  assert.equal(r.status, 204);
  const despues = await agente.get('/api/v1/sesion');
  assert.equal(despues.status, 401);
  assert.equal(despues.body.error.tipo, 'no_autenticado', 'cerrar sesión no es "expirada"');
  assert.equal((await request(app).delete('/api/v1/sesion')).status, 401);
});

test('contraseña temporal: solo DELETE /sesion y PUT /sesion/contrasena hasta cambiarla (escenarios 1 y 17)', async (t) => {
  const { app } = await preparar(t, { temporales: true });
  const agente = request.agent(app);
  const r = await entrar(agente, 'vendedor');
  assert.equal(r.body.redireccion, '/cambiar-contrasena');
  assert.equal(r.body.debeCambiarContrasena, true);

  const bloqueado = await agente.get('/api/v1/sesion');
  assert.equal(bloqueado.status, 403);
  assert.equal(bloqueado.body.error.tipo, 'sin_permiso');
  assert.equal((await agente.get('/api/v1/demo/sesion')).status, 403);
  assert.equal((await agente.put('/api/v1/sesion/sucursal-trabajo').send({ sucursalId: 3 })).status, 403);
  // páginas → /cambiar-contrasena
  const pagina = await agente.get('/panel/punto-de-venta');
  assert.equal(pagina.status, 303);
  assert.equal(pagina.headers.location, '/cambiar-contrasena');
  assert.equal((await agente.get('/catalogo')).headers.location, '/cambiar-contrasena');
  assert.equal((await agente.get('/cambiar-contrasena')).status, 200);

  const malo = await agente.put('/api/v1/sesion/contrasena').send({ actual: 'mala', nueva: 'nueva123', confirmacion: 'nueva123' });
  assert.equal(malo.status, 400);
  assert.equal(malo.body.error.campos.actual, mensaje('M-AUT-01'));

  const antes = cookie(r, 'dd.sid').split(';')[0];
  const cambio = await agente.put('/api/v1/sesion/contrasena').send({ actual: CONTRASENA, nueva: 'nueva123', confirmacion: 'nueva123' });
  assert.equal(cambio.status, 200);
  assert.deepEqual(cambio.body, { mensaje: 'Contraseña actualizada', redireccion: '/panel/punto-de-venta' });
  assert.notEqual(cookie(cambio, 'dd.sid').split(';')[0], antes, 'regenera la sesión');

  const ahora = await agente.get('/api/v1/sesion');
  assert.equal(ahora.status, 200);
  assert.equal(ahora.body.debeCambiarContrasena, false);
  assert.equal((await agente.get('/panel/punto-de-venta')).status, 200);
});

test('contraseña temporal generada por el admin: se entra con ella y obliga a cambiarla (escenario 17)', async (t) => {
  const { app, contenedor } = await preparar(t);
  const { contrasenaTemporal } = await generarContrasenaTemporal(contenedor, { rol: 'admin' }, { usuario: 'encargado' }, { cifrador });
  const agente = request.agent(app);
  assert.equal((await entrar(agente, 'encargado', CONTRASENA)).status, 401, 'la anterior ya no sirve');
  const r = await entrar(agente, 'encargado', contrasenaTemporal);
  assert.equal(r.status, 200);
  assert.equal(r.body.redireccion, '/cambiar-contrasena');
  const pagina = await agente.get('/panel/informes');
  assert.equal(pagina.headers.location, '/cambiar-contrasena');
});

test('sesión expirada tras 30 min sin actividad → 401 sesion_expirada; con actividad se renueva (escenario 20)', async (t) => {
  const { app, reloj } = await preparar(t);
  const agente = request.agent(app);
  await entrar(agente, 'admin');
  reloj.avanzar(29 * MIN);
  assert.equal((await agente.get('/api/v1/sesion')).status, 200, 'actividad a los 29 min');
  reloj.avanzar(29 * MIN);
  assert.equal((await agente.get('/api/v1/sesion')).status, 200, 'se renovó: 29 min después sigue');
  reloj.avanzar(31 * MIN);
  const r = await agente.get('/api/v1/sesion');
  assert.equal(r.status, 401);
  assert.deepEqual(r.body, { error: { tipo: 'sesion_expirada', mensaje: mensaje('M-AUT-09'), campos: {} } });
  const otra = await agente.get('/api/v1/sesion');
  assert.equal(otra.status, 401);
  assert.equal(otra.body.error.tipo, 'no_autenticado', 'el aviso de expiración sale una sola vez');
});

test('sesión expirada en el navegador (sin dd.sid pero con la marca) → sesion_expirada / página con expirada=1', async (t) => {
  const { app } = await preparar(t);
  const api = await request(app).get('/api/v1/sesion').set('Cookie', 'dd.activa=1');
  assert.equal(api.status, 401);
  assert.equal(api.body.error.tipo, 'sesion_expirada');
  const pagina = await request(app).get('/panel/informes').set('Cookie', 'dd.activa=1');
  assert.equal(pagina.status, 303);
  assert.equal(pagina.headers.location, '/iniciar-sesion?expirada=1&siguiente=%2Fpanel%2Finformes');
  const login = await request(app).get(pagina.headers.location);
  assert.match(login.text, new RegExp(mensaje('M-AUT-09')));
});

test('cuenta desactivada durante la sesión → se destruye y responde como sin sesión', async (t) => {
  const { app, contenedor } = await preparar(t);
  const agente = request.agent(app);
  await entrar(agente, 'vendedor');
  assert.equal((await agente.get('/api/v1/sesion')).status, 200);
  await contenedor.repos.usuarios.actualizar(3, { activo: false });
  const r = await agente.get('/api/v1/sesion');
  assert.equal(r.status, 401);
  assert.equal(r.body.error.tipo, 'no_autenticado');
  await contenedor.repos.usuarios.actualizar(3, { activo: true });
  assert.equal((await agente.get('/api/v1/sesion')).status, 401, 'la sesión ya no existe');
});

test('PUT /sesion/sucursal-trabajo: vendedor cambia a Her-Vaz; inactiva 400; admin 403; se reinicia al entrar', async (t) => {
  const { app } = await preparar(t);
  const agente = request.agent(app);
  await entrar(agente, 'vendedor');
  const r = await agente.put('/api/v1/sesion/sucursal-trabajo').send({ sucursalId: 3 });
  assert.equal(r.status, 200);
  assert.equal(r.body.sucursalTrabajo.nombre, 'Her-Vaz');
  assert.equal((await agente.get('/api/v1/sesion')).body.sucursalTrabajo.nombre, 'Her-Vaz');
  const inactiva = await agente.put('/api/v1/sesion/sucursal-trabajo').send({ sucursalId: 4 });
  assert.equal(inactiva.status, 400);
  assert.ok(inactiva.body.error.campos.sucursalId);
  await entrar(agente, 'vendedor');
  assert.equal((await agente.get('/api/v1/sesion')).body.sucursalTrabajo.nombre, 'El Inge', 'vuelve a la base');

  const admin = request.agent(app);
  await entrar(admin, 'admin');
  assert.equal((await admin.put('/api/v1/sesion/sucursal-trabajo').send({ sucursalId: 2 })).status, 403);
  assert.equal((await request(app).put('/api/v1/sesion/sucursal-trabajo').send({ sucursalId: 2 })).status, 401);
});

test('POST /clientes: crea cuenta, inicia sesión y regresa a `siguiente` (escenario 3)', async (t) => {
  const { app } = await preparar(t);
  const agente = request.agent(app);
  const r = await agente.post('/api/v1/clientes').send({ nombre: 'Ana López', usuario: 'ana.lopez', telefono: '418 123-4567', contrasena: 'secreto', siguiente: '/producto/DD-1110' });
  assert.equal(r.status, 201);
  assert.equal(r.body.rol, 'cliente');
  assert.equal(r.body.redireccion, '/producto/DD-1110');
  assert.equal(r.body.usuario.telefono, '4181234567');
  assert.ok(sinHash(r.body));
  assert.ok(cookie(r, 'dd.sid'));
  const sesion = await agente.get('/api/v1/sesion');
  assert.equal(sesion.body.usuario.usuario, 'ana.lopez');
  assert.equal(sesion.body.rol, 'cliente');
});

test('POST /clientes: usuario repetido → 409 campos.usuario M-AUT-03; F2 inválido → 400', async (t) => {
  const { app } = await preparar(t);
  const dup = await request(app).post('/api/v1/clientes').send({ nombre: 'Otra Persona', usuario: 'Vendedor', telefono: '4181234567', contrasena: 'secreto' });
  assert.equal(dup.status, 409);
  assert.deepEqual(dup.body, { error: { tipo: 'conflicto', mensaje: mensaje('M-AUT-03'), campos: { usuario: mensaje('M-AUT-03') } } });
  const malo = await request(app).post('/api/v1/clientes').send({ nombre: 'Ana', usuario: 'a b', telefono: '12', contrasena: '1' });
  assert.equal(malo.status, 400);
  assert.deepEqual(Object.keys(malo.body.error.campos).sort(), ['contrasena', 'telefono', 'usuario']);
});

test('ninguna respuesta de la API de sesión incluye el hash ni datos de otra cuenta', async (t) => {
  const { app } = await preparar(t);
  const agente = request.agent(app);
  const respuestas = [await entrar(agente, 'cliente1'), await agente.get('/api/v1/sesion')];
  respuestas.push(await request(app).post('/api/v1/clientes').send({ nombre: 'Luis Pérez', usuario: 'luis', telefono: '4181112233', contrasena: 'secreto' }));
  for (const r of respuestas) {
    assert.ok(sinHash(r.text), r.req.path);
    assert.doesNotMatch(r.text, /"usuario":"(admin|encargado|vendedor|inactivo)"/, 'no filtra otras cuentas');
  }
  const sesion = respuestas[1].body;
  assert.equal(sesion.usuario.usuario, 'cliente1');
});
