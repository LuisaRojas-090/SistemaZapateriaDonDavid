// Páginas P6, P7, P8 (POST tradicional) y guardias en páginas y API.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { mensaje } from '../../../src/dominio/mensajes.js';
import { CONTRASENA } from '../../unitarias/autenticacion/_infra.js';
import { crearAppDePrueba } from './_app.js';

async function preparar(t, opciones) {
  const p = await crearAppDePrueba(opciones);
  t.after(p.limpiar);
  return p;
}

const entrarPagina = (agente, usuario, contrasena = CONTRASENA, siguiente) =>
  agente.post('/iniciar-sesion').type('form').send({ usuario, contrasena, ...(siguiente ? { siguiente } : {}) });

const errorDe = (html, campo) => html.match(new RegExp(`data-dd-error-de="${campo}">([^<]*)<`))?.[1] ?? '';

const contar = (html, regex) => (html.match(new RegExp(regex.source, 'g')) ?? []).length;

// C-3 (D-31a) y D-003/D-005: P6–P8 usan el layout `simple` de 05, no el provisional.
function comprobarLayoutSimple(html, titulo) {
  assert.match(html, new RegExp(`<title>${titulo} · Zapatería Don David</title>`));
  assert.match(html, /<body class="dd-layout-simple/, 'layout simple de 05');
  assert.equal(contar(html, /dd-accesibilidad--flotante/), 1, 'un solo botón de accesibilidad');
  assert.equal(contar(html, /<img[^>]*logo-don-david\.png/), 1, 'un solo logo');
  assert.match(html, /<a class="dd-saltar" href="#contenido">Saltar al contenido<\/a>/, '"Saltar al contenido" visible al enfocarse (D-003)');
  assert.doesNotMatch(html, /dd-visualmente-oculto" href="#contenido"/);
  assert.equal(contar(html, /<main /), 1);
  assert.equal(contar(html, /src="\/js\/autenticacion\/formularios\.js"/), 1);
  assert.doesNotMatch(html, /<script>(?!<\/script>)|onclick=/, 'sin scripts en línea (CSP)');
}

test('P6, P7 y P8 usan el layout simple (un botón de accesibilidad, un logo, "Saltar al contenido" con dd-saltar)', async (t) => {
  const { app } = await preparar(t);
  comprobarLayoutSimple((await request(app).get('/iniciar-sesion')).text, 'Iniciar sesión');
  comprobarLayoutSimple((await request(app).get('/crear-cuenta')).text, 'Crear cuenta');
  const agente = request.agent(app);
  await entrarPagina(agente, 'admin');
  comprobarLayoutSimple((await agente.get('/cambiar-contrasena')).text, 'Cambiar contraseña');
  // también al repintar con errores
  comprobarLayoutSimple((await entrarPagina(request(app), 'admin', 'incorrecta')).text, 'Iniciar sesión');
});

// ---------------- P6 ----------------

test('P6: pinta F1 con logo, accesibilidad flotante, enlaces y texto de recuperación', async (t) => {
  const { app } = await preparar(t);
  const r = await request(app).get('/iniciar-sesion?siguiente=/apartar/DD-1110');
  assert.equal(r.status, 200);
  assert.match(r.text, /<title>Iniciar sesión · Zapatería Don David<\/title>/);
  assert.match(r.text, /<h1[^>]*>Iniciar sesión<\/h1>/);
  assert.match(r.text, /logo-don-david\.png/);
  assert.match(r.text, /dd-accesibilidad--flotante/);
  assert.match(r.text, /name="usuario"[^>]*required/);
  assert.match(r.text, /type="password"/);
  assert.match(r.text, /data-dd-alternar-contrasena/);
  assert.match(r.text, /name="siguiente" value="\/apartar\/DD-1110"/);
  assert.match(r.text, /href="\/crear-cuenta\?siguiente=%2Fapartar%2FDD-1110"/);
  assert.match(r.text, /¿Olvidaste tu contraseña\?/);
  assert.match(r.text, /Pide en cualquier sucursal una contraseña temporal\. Al entrar con ella te pediremos crear una nueva\./);
  assert.match(r.text, /src="\/js\/autenticacion\/formularios\.js"/);
  assert.doesNotMatch(r.text, /<script>(?!<\/script>)|onclick=/, 'sin scripts en línea (CSP)');
  assert.doesNotMatch(r.text, new RegExp(mensaje('M-AUT-09')));
});

test('P6: `siguiente` externo no se conserva en el formulario', async (t) => {
  const { app } = await preparar(t);
  const r = await request(app).get('/iniciar-sesion?siguiente=//malo.example');
  assert.doesNotMatch(r.text, /malo\.example/);
});

test('P6: credenciales malas vuelven a pintar el formulario (200, sin error de consola) con M-AUT-01 y conservan el usuario', async (t) => {
  const { app } = await preparar(t);
  const r = await entrarPagina(request(app), 'admin', 'incorrecta');
  assert.equal(r.status, 200);
  assert.match(r.text, new RegExp(mensaje('M-AUT-01')));
  assert.match(r.text, /name="usuario"[^>]*value="admin"/);
  assert.doesNotMatch(r.text, /value="incorrecta"/, 'nunca devuelve la contraseña');
  const f1 = await request(app).post('/iniciar-sesion').type('form').send({ usuario: '', contrasena: '' });
  assert.equal(f1.status, 200);
  assert.equal(errorDe(f1.text, 'usuario'), mensaje('M-GEN-01'));
  assert.equal(errorDe(f1.text, 'contrasena'), mensaje('M-GEN-01'));
});

test('P6: cuenta desactivada → M-AUT-10', async (t) => {
  const { app } = await preparar(t);
  const r = await entrarPagina(request(app), 'inactivo');
  assert.equal(r.status, 200);
  assert.match(r.text, new RegExp(mensaje('M-AUT-10')));
});

test('P6: cada rol entra a su pantalla inicial; cliente vuelve a `siguiente`', async (t) => {
  const { app } = await preparar(t);
  const casos = [['admin', '/panel/informes'], ['encargado', '/panel/informes'], ['vendedor', '/panel/punto-de-venta'], ['cliente1', '/catalogo']];
  for (const [usuario, ruta] of casos) {
    const agente = request.agent(app);
    const r = await entrarPagina(agente, usuario);
    assert.equal(r.status, 303, usuario);
    assert.equal(r.headers.location, ruta);
    const destino = await agente.get(ruta);
    assert.equal(destino.status, 200, `${usuario} abre ${ruta}`);
  }
  const r = await entrarPagina(request(app), 'cliente1', CONTRASENA, '/apartar/DD-1110?talla=30&suc=3');
  assert.equal(r.headers.location, '/apartar/DD-1110?talla=30&suc=3');
});

test('P6 y P7: con sesión redirigen a la pantalla inicial del rol', async (t) => {
  const { app } = await preparar(t);
  const agente = request.agent(app);
  await entrarPagina(agente, 'vendedor');
  for (const ruta of ['/iniciar-sesion', '/crear-cuenta']) {
    const r = await agente.get(ruta);
    assert.equal(r.status, 303);
    assert.equal(r.headers.location, '/panel/punto-de-venta');
  }
});

test('P6: ?expirada=1 muestra M-AUT-09', async (t) => {
  const { app } = await preparar(t);
  const r = await request(app).get('/iniciar-sesion?expirada=1');
  assert.match(r.text, new RegExp(mensaje('M-AUT-09')));
});

test('P6: con sesión expirada por inactividad, una página protegida lleva a iniciar sesión con expirada=1 (escenario 20)', async (t) => {
  const { app, reloj } = await preparar(t);
  const agente = request.agent(app);
  await entrarPagina(agente, 'admin');
  reloj.avanzar(31 * 60 * 1000);
  const r = await agente.get('/panel/informes');
  assert.equal(r.status, 303);
  assert.equal(r.headers.location, '/iniciar-sesion?expirada=1&siguiente=%2Fpanel%2Finformes');
  const login = await agente.get(r.headers.location);
  assert.match(login.text, new RegExp(mensaje('M-AUT-09')));
  const vuelta = await entrarPagina(agente, 'admin', CONTRASENA, '/panel/informes');
  assert.equal(vuelta.headers.location, '/panel/informes');
});

// ---------------- P7 ----------------

test('P7: pinta F2 con el texto y el enlace a iniciar sesión (conserva `siguiente`)', async (t) => {
  const { app } = await preparar(t);
  const r = await request(app).get('/crear-cuenta?siguiente=/producto/DD-1110');
  assert.equal(r.status, 200);
  assert.match(r.text, /Necesitas cuenta para apartar\. Ver el catálogo no la requiere\./);
  for (const campo of ['nombre', 'usuario', 'telefono', 'contrasena']) assert.match(r.text, new RegExp(`name="${campo}"`));
  assert.match(r.text, /3 o más letras o números, sin espacios/);
  assert.match(r.text, /href="\/iniciar-sesion\?siguiente=%2Fproducto%2FDD-1110"/);
});

test('P7: crea la cuenta, queda con sesión y vuelve a la página de origen (escenario 3)', async (t) => {
  const { app } = await preparar(t);
  const agente = request.agent(app);
  const r = await agente.post('/crear-cuenta').type('form').send({ nombre: 'Ana López', usuario: 'ana', telefono: '418-123 4567', contrasena: 'secreto', siguiente: '/producto/DD-1110' });
  assert.equal(r.status, 303);
  assert.equal(r.headers.location, '/producto/DD-1110');
  const sesion = await agente.get('/api/v1/sesion');
  assert.equal(sesion.body.usuario.usuario, 'ana');
  const catalogo = await agente.get('/catalogo');
  assert.match(catalogo.text, /catalogo ana/);
});

test('P7: muestra todos los errores a la vez, incluido M-AUT-03, y conserva lo capturado', async (t) => {
  const { app } = await preparar(t);
  const r = await request(app).post('/crear-cuenta').type('form').send({ nombre: 'A', usuario: 'Admin', telefono: '12-34', contrasena: '1' });
  assert.equal(r.status, 200);
  assert.equal(errorDe(r.text, 'nombre'), mensaje('M-AUT-07'));
  assert.equal(errorDe(r.text, 'usuario'), mensaje('M-AUT-03'));
  assert.equal(errorDe(r.text, 'telefono'), mensaje('M-AUT-05'));
  assert.equal(errorDe(r.text, 'contrasena'), mensaje('M-AUT-06'));
  assert.match(r.text, /Corrige estos 4 datos para continuar/);
  assert.match(r.text, /name="telefono"[^>]*value="12-34"/);
  const dup = await request(app).post('/crear-cuenta').type('form').send({ nombre: 'Otra Persona', usuario: 'cliente1', telefono: '4181234567', contrasena: 'secreto' });
  assert.equal(dup.status, 200);
  assert.equal(errorDe(dup.text, 'usuario'), mensaje('M-AUT-03'));
});

// ---------------- P8 ----------------

test('P8: obligatoria con temporal; al guardar redirige a la pantalla inicial con el toast "Contraseña actualizada"', async (t) => {
  const { app } = await preparar(t, { temporales: true });
  const agente = request.agent(app);
  const r = await entrarPagina(agente, 'encargado');
  assert.equal(r.headers.location, '/cambiar-contrasena');
  const pagina = await agente.get('/cambiar-contrasena');
  assert.match(pagina.text, /Por seguridad, crea una contraseña nueva para continuar\./);
  assert.match(pagina.text, /La temporal que te dieron/);
  assert.match(pagina.text, /action="\/cerrar-sesion"/);

  const malo = await agente.post('/cambiar-contrasena').type('form').send({ actual: CONTRASENA, nueva: 'nueva123', confirmacion: 'otra123' });
  assert.equal(malo.status, 200);
  assert.equal(errorDe(malo.text, 'confirmacion'), mensaje('M-AUT-08'));

  const ok = await agente.post('/cambiar-contrasena').type('form').send({ actual: CONTRASENA, nueva: 'nueva123', confirmacion: 'nueva123' });
  assert.equal(ok.status, 303);
  assert.equal(ok.headers.location, '/panel/informes');
  const inicio = await agente.get('/panel/informes');
  assert.equal(inicio.status, 200);
  // el aviso viaja en la sesión hasta la siguiente página y se consume una vez
  const conAviso = await (async () => {
    const a = request.agent(app);
    await entrarPagina(a, 'cliente1');
    await a.post('/cambiar-contrasena').type('form').send({ actual: CONTRASENA, nueva: 'otra456', confirmacion: 'otra456' });
    return [await a.get('/catalogo'), await a.get('/catalogo')];
  })();
  assert.match(conAviso[0].text, /aviso:Contraseña actualizada/);
  assert.doesNotMatch(conAviso[1].text, /aviso:/);
});

test('P8: cambio voluntario (no obligatorio) muestra Cancelar y no el texto de seguridad', async (t) => {
  const { app } = await preparar(t);
  const agente = request.agent(app);
  await entrarPagina(agente, 'admin');
  const r = await agente.get('/cambiar-contrasena');
  assert.equal(r.status, 200);
  assert.doesNotMatch(r.text, /Por seguridad/);
  assert.doesNotMatch(r.text, /La temporal que te dieron/);
  // C-2 (D-24) / D-004: texto fuera de la especificación
  assert.doesNotMatch(r.text, /Escribe tu contraseña actual y la nueva/);
  assert.match(r.text, /Cancelar/);
});

test('P8: sin sesión → iniciar sesión con `siguiente`', async (t) => {
  const { app } = await preparar(t);
  const r = await request(app).get('/cambiar-contrasena');
  assert.equal(r.status, 303);
  assert.equal(r.headers.location, '/iniciar-sesion?siguiente=%2Fcambiar-contrasena');
});

test('Cerrar sesión (POST /cerrar-sesion) funciona incluso con contraseña temporal', async (t) => {
  const { app } = await preparar(t, { temporales: true });
  const agente = request.agent(app);
  await entrarPagina(agente, 'vendedor');
  const r = await agente.post('/cerrar-sesion');
  assert.equal(r.status, 303);
  assert.equal(r.headers.location, '/iniciar-sesion');
  assert.equal((await agente.get('/api/v1/sesion')).status, 401);
});

// ---------------- Guardias ----------------

test('requiereSesion: página → /iniciar-sesion?siguiente=…; API → 401', async (t) => {
  const { app } = await preparar(t);
  const p = await request(app).get('/demo-sesion?x=1');
  assert.equal(p.status, 303);
  assert.equal(p.headers.location, '/iniciar-sesion?siguiente=%2Fdemo-sesion%3Fx%3D1');
  const a = await request(app).get('/api/v1/demo/sesion');
  assert.equal(a.status, 401);
  assert.equal(a.body.error.tipo, 'no_autenticado');
});

test('requierePersonal: sin sesión → "solo personal" (401); cliente → 401 en página y 403 en API', async (t) => {
  const { app } = await preparar(t);
  const p = await request(app).get('/panel/x');
  assert.equal(p.status, 401);
  assert.match(p.text, /Esta zona es solo para el personal\. Inicia sesión con una cuenta autorizada\./);
  assert.equal((await request(app).get('/api/v1/demo/personal')).status, 401);
  const cliente = request.agent(app);
  await entrarPagina(cliente, 'cliente1');
  assert.equal((await cliente.get('/panel/x')).status, 401);
  assert.equal((await cliente.get('/api/v1/demo/personal')).status, 403);
  const vendedor = request.agent(app);
  await entrarPagina(vendedor, 'vendedor');
  assert.equal((await vendedor.get('/panel/x')).status, 200);
});

test('requierePantalla: vendedor en /panel/inventario → 403 Acceso denegado; POST /productos → 403 (escenario 15)', async (t) => {
  const { app } = await preparar(t);
  const vendedor = request.agent(app);
  await entrarPagina(vendedor, 'vendedor');
  const p = await vendedor.get('/panel/inventario');
  assert.equal(p.status, 403);
  assert.match(p.text, /Tu rol \(Vendedor\) no tiene permiso para ver Inventario\./);
  const a = await vendedor.post('/api/v1/productos').send({});
  assert.equal(a.status, 403);
  assert.equal(a.body.error.tipo, 'sin_permiso');
  const encargado = request.agent(app);
  await entrarPagina(encargado, 'encargado');
  assert.equal((await encargado.get('/panel/inventario')).status, 200);
  assert.equal((await encargado.post('/api/v1/productos').send({})).status, 200);
});

test('requiereAccion: usa puede(rol, accion, contexto) con la sucursal de trabajo', async (t) => {
  const { app } = await preparar(t);
  const admin = request.agent(app);
  await entrarPagina(admin, 'admin');
  assert.equal((await admin.post('/api/v1/demo/fotos')).status, 200);
  const encargado = request.agent(app);
  await entrarPagina(encargado, 'encargado');
  assert.equal((await encargado.post('/api/v1/demo/fotos')).status, 403);
  // vendedor de El Inge (2): recibe en 2, no en 3; tras "Trabajando en" Her-Vaz sí en 3
  const vendedor = request.agent(app);
  await entrarPagina(vendedor, 'vendedor');
  assert.equal((await vendedor.post('/api/v1/demo/recibir/2')).status, 200);
  assert.equal((await vendedor.post('/api/v1/demo/recibir/3')).status, 403);
  await vendedor.put('/api/v1/sesion/sucursal-trabajo').send({ sucursalId: 3 });
  assert.equal((await vendedor.post('/api/v1/demo/recibir/3')).status, 200);
  assert.equal((await request(app).post('/api/v1/demo/fotos')).status, 401);
});

test('requiereCliente (D-13): en páginas identifica el caso; en la API corta sin sesión o para el personal', async (t) => {
  const { app, contenedor } = await preparar(t);
  const anon = await request(app).get('/apartar/DD-1110?talla=30');
  assert.equal(anon.status, 200);
  assert.equal(anon.body.caso, 'sin-sesion');
  assert.equal(anon.body.urlIniciarSesion, '/iniciar-sesion?siguiente=%2Fapartar%2FDD-1110%3Ftalla%3D30');

  const vendedor = request.agent(app);
  await entrarPagina(vendedor, 'vendedor');
  assert.equal((await vendedor.get('/apartar/DD-1110')).body.caso, 'personal');
  assert.equal((await vendedor.get('/api/v1/demo/cliente')).status, 403);

  const cliente = request.agent(app);
  await entrarPagina(cliente, 'cliente1');
  assert.equal((await cliente.get('/apartar/DD-1110')).body.caso, null);
  await contenedor.repos.clientes.actualizar(4, { bloqueado: true, motivoBloqueo: '2 apartados vencidos sin recoger (AP-000001, AP-000002)' });
  const bloqueado = (await cliente.get('/apartar/DD-1110')).body;
  assert.equal(bloqueado.caso, 'bloqueado');
  assert.match(bloqueado.motivo, /AP-000001/);
  assert.equal((await cliente.get('/api/v1/demo/cliente')).status, 200, 'Mis apartados se puede ver bloqueado');
  assert.equal((await request(app).get('/api/v1/demo/cliente')).status, 401);
});

test('res.locals.sesion: null sin sesión; con sesión trae usuario, pantallas y "Trabajando en"', async (t) => {
  const { app } = await preparar(t);
  assert.match((await request(app).get('/catalogo')).text, /catalogo anonimo/);
  const cliente = request.agent(app);
  await entrarPagina(cliente, 'cliente1');
  assert.match((await cliente.get('/catalogo')).text, /catalogo cliente1/);
});
