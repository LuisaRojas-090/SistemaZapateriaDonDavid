// API y páginas de Administración (agente 09, api.md §4.4): permisos (encargado y vendedor → 403), escenarios 9,
// 16 y 17, empleado eliminado sin acceso (también su sesión abierta), contraseña temporal una sola vez y nunca en
// claro, y "Agregar producto" de una sucursal que abre el alta de Inventario con esa sucursal marcada.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { crearAppDePrueba, datosDe, entrar } from './_app.js';

const limpiezas = [];
after(() => limpiezas.forEach((f) => f()));

async function preparar() {
  const r = await crearAppDePrueba();
  limpiezas.push(r.limpiar);
  return r;
}

const API = '/api/v1';

test('permisos: sin sesión 401; cliente, encargado y vendedor reciben 403 en todo lo del admin', async () => {
  const { app } = await preparar();
  const llamadas = [
    ['post', '/sucursales', { nombre: 'Nueva' }],
    ['patch', '/sucursales/2', { activa: false }],
    ['get', '/empleados'],
    ['post', '/empleados', { nombre: 'Pedro Pérez', usuario: 'pedro', rol: 'vendedor', sucursal: 1 }],
    ['patch', '/empleados/vendedor', { sucursalId: 3 }],
    ['delete', '/empleados/vendedor'],
    ['post', '/usuarios/vendedor/contrasena-temporal', {}],
    ['get', '/clientes'],
    ['post', '/clientes/cliente1/desbloqueo', {}],
  ];
  for (const [m, ruta, cuerpo] of llamadas) {
    const r = await request(app)[m](API + ruta).send(cuerpo);
    assert.equal(r.status, 401, `${m} ${ruta} sin sesión`);
  }
  for (const usuario of ['encargado', 'vendedor', 'cliente1']) {
    const agente = await entrar(app, usuario);
    for (const [m, ruta, cuerpo] of llamadas) {
      const r = await agente[m](API + ruta).send(cuerpo);
      assert.equal(r.status, 403, `${usuario}: ${m} ${ruta}`);
      assert.equal(r.body.error.tipo, 'sin_permiso');
    }
  }
  const cliente = await entrar(app, 'cliente1');
  assert.equal((await cliente.get(`${API}/sucursales`)).status, 403);
  assert.equal((await cliente.get(`${API}/empleados?sucursal=1`)).status, 403);
});

test('GET /sucursales: personal ve Sucursal[] (activas=1 filtra); admin ve el resumen con modelos y pares; GET /empleados?sucursal para F9', async () => {
  const { app } = await preparar();
  const vendedor = await entrar(app, 'vendedor');
  const r = await vendedor.get(`${API}/sucursales`);
  assert.equal(r.status, 200);
  assert.equal(r.headers['cache-control'], 'no-store');
  assert.equal(r.body.sucursales[0].nombre, 'Don David');
  assert.equal(r.body.sucursales[0].modelos, undefined);
  assert.ok(!(await vendedor.get(`${API}/sucursales?activas=1`)).body.sucursales.some((s) => s.nombre === 'Cerrada'));
  const emp = await vendedor.get(`${API}/empleados?sucursal=1`);
  assert.equal(emp.status, 200);
  assert.deepEqual(Object.keys(emp.body.empleados[0]).sort(), ['id', 'nombre', 'rol']);
  assert.equal((await vendedor.get(`${API}/empleados?sucursal=99`)).status, 404);

  const admin = await entrar(app, 'admin');
  const a = await admin.get(`${API}/sucursales`);
  assert.ok(a.body.sucursales.every((s) => Number.isInteger(s.modelos) && Number.isInteger(s.pares)));
  assert.equal(a.body.sucursales[0].listaModelos, undefined);
  assert.ok(Array.isArray((await admin.get(`${API}/sucursales?detalle=1`)).body.sucursales[0].listaModelos));
});

test('POST/PATCH /sucursales: 201 activa no principal; 409 duplicado con otra capitalización; 400; 404; WhatsApp', async () => {
  const { app } = await preparar();
  const admin = await entrar(app, 'admin');
  const c = await admin.post(`${API}/sucursales`).send({ nombre: 'Plaza Centro', whatsapp: '4181112233' });
  assert.equal(c.status, 201);
  assert.equal(c.body.sucursal.activa, true);
  assert.equal(c.body.sucursal.principal, false);

  const dup = await admin.post(`${API}/sucursales`).send({ nombre: 'PLAZA centro' });
  assert.equal(dup.status, 409);
  assert.deepEqual(dup.body.error, { tipo: 'conflicto', mensaje: 'Esa sucursal ya existe.', campos: { nombre: 'Esa sucursal ya existe.' } });

  const mal = await admin.post(`${API}/sucursales`).send({ nombre: '', whatsapp: '12' });
  assert.equal(mal.status, 400);
  assert.deepEqual(Object.keys(mal.body.error.campos).sort(), ['nombre', 'whatsapp'], 'todos los errores a la vez');

  const wa = await admin.patch(`${API}/sucursales/${c.body.sucursal.id}`).send({ whatsapp: '' });
  assert.equal(wa.status, 200);
  assert.equal(wa.body.sucursal.whatsapp, '');
  assert.equal((await admin.patch(`${API}/sucursales/${c.body.sucursal.id}`).send({ whatsapp: '418' })).status, 400);
  assert.equal((await admin.patch(`${API}/sucursales/${c.body.sucursal.id}`).send({})).status, 400);
  assert.equal((await admin.patch(`${API}/sucursales/999`).send({ activa: false })).status, 404);
});

test('escenario 16: desactivar El Inge la quita del catálogo y de los filtros; la principal no se desactiva (409 M-SU-03)', async () => {
  const { app } = await preparar();
  const admin = await entrar(app, 'admin');
  const principal = await admin.patch(`${API}/sucursales/1`).send({ activa: false });
  assert.equal(principal.status, 409);
  assert.equal(principal.body.error.mensaje, 'La sucursal principal no se puede desactivar.');

  const antes = await request(app).get(`${API}/catalogo/productos?suc=El%20Inge`);
  assert.ok(antes.body.productos.some((p) => p.sucursales.some((s) => s.nombre === 'El Inge')));

  const r = await admin.patch(`${API}/sucursales/2`).send({ activa: false });
  assert.equal(r.status, 200);
  assert.equal(r.body.sucursal.activa, false);

  const catalogo = await request(app).get(`${API}/catalogo/productos`);
  assert.ok(catalogo.body.productos.every((p) => p.sucursales.every((s) => s.nombre !== 'El Inge')));
  const filtros = await request(app).get(`${API}/catalogo/filtros`);
  assert.ok(!filtros.body.sucursales.some((s) => s.nombre === 'El Inge'));
  // Ya no se puede asignar a empleados nuevos
  const emp = await admin.post(`${API}/empleados`).send({ nombre: 'Pedro Pérez', usuario: 'pedro', rol: 'vendedor', sucursal: 2 });
  assert.equal(emp.status, 400);
  assert.equal(emp.body.error.campos.sucursal, 'Elige la sucursal.');
});

test('escenario 17: crear empleado muestra la contraseña temporal una sola vez; al entrar debe cambiarla', async () => {
  const { app, contenedor } = await preparar();
  const admin = await entrar(app, 'admin');
  const r = await admin.post(`${API}/empleados`).send({ nombre: 'Pedro Pérez', usuario: 'pedro', rol: 'vendedor', sucursal: 3 });
  assert.equal(r.status, 201);
  assert.equal(r.headers['cache-control'], 'no-store');
  assert.match(r.body.contrasenaTemporal, /^[A-Za-z2-9]{8}$/);
  assert.equal(r.body.empleado.contrasenaTemporal, true);
  assert.equal(r.body.empleado.sucursal, 'Her-Vaz');
  assert.equal(r.body.empleado.hashContrasena, undefined);
  const temporal = r.body.contrasenaTemporal;

  // Nunca vuelve a aparecer ni se guarda en claro.
  const lista = await admin.get(`${API}/empleados`);
  assert.ok(!JSON.stringify(lista.body).includes(temporal));
  assert.ok(!lista.body.empleados.some((e) => 'hashContrasena' in e));
  const pagina = await admin.get('/panel/empleados');
  assert.ok(!pagina.text.includes(temporal));
  const guardado = await contenedor.repos.usuarios.buscarPorUsuario('pedro');
  assert.ok(!JSON.stringify(guardado).includes(temporal));

  const dup = await admin.post(`${API}/empleados`).send({ nombre: 'Otra', usuario: 'cliente1', rol: 'vendedor', sucursal: 3 });
  assert.equal(dup.status, 409);
  assert.equal(dup.body.error.campos.usuario, 'Ese usuario ya existe. Elige otro.');

  const pedro = request.agent(app);
  const s = await pedro.post(`${API}/sesion`).send({ usuario: 'pedro', contrasena: temporal });
  assert.equal(s.status, 200);
  assert.equal(s.body.debeCambiarContrasena, true);
  assert.equal(s.body.redireccion, '/cambiar-contrasena');
  const panel = await pedro.get('/panel/punto-de-venta');
  assert.equal(panel.status, 303);
  assert.equal(panel.headers.location, '/cambiar-contrasena');
});

test('eliminar empleado: 204, ya no inicia sesión y su sesión abierta deja de funcionar; 409 a sí mismo o a un admin', async () => {
  const { app, contenedor } = await preparar();
  const admin = await entrar(app, 'admin');
  const vendedor = await entrar(app, 'vendedor');
  assert.equal((await vendedor.get(`${API}/sesion`)).status, 200);

  const yo = await admin.delete(`${API}/empleados/admin`);
  assert.equal(yo.status, 409);
  assert.equal(yo.body.error.mensaje, 'No puedes eliminar tu propia cuenta ni la de un administrador.');

  const r = await admin.delete(`${API}/empleados/vendedor`);
  assert.equal(r.status, 204);
  assert.equal((await vendedor.get(`${API}/sesion`)).status, 401, 'la sesión abierta deja de funcionar');
  const login = await request(app).post(`${API}/sesion`).send({ usuario: 'vendedor', contrasena: 'semilla' });
  assert.equal(login.status, 403);
  assert.equal(login.body.error.mensaje, 'Esta cuenta está desactivada.');
  assert.equal((await contenedor.repos.usuarios.buscarPorUsuario('vendedor')).nombre.length > 0, true, 'sigue en la bitácora con su nombre');
  assert.equal((await admin.delete(`${API}/empleados/vendedor`)).status, 404);
});

test('PATCH /empleados/:usuario reasigna; contraseña temporal de empleado obliga a cambiarla en su sesión abierta', async () => {
  const { app } = await preparar();
  const admin = await entrar(app, 'admin');
  const r = await admin.patch(`${API}/empleados/vendedor`).send({ sucursalId: 3 });
  assert.equal(r.status, 200);
  assert.equal(r.body.empleado.sucursal, 'Her-Vaz');
  assert.equal((await admin.patch(`${API}/empleados/vendedor`).send({ sucursalId: 4 })).status, 400);
  assert.equal((await admin.patch(`${API}/empleados/nadie`).send({ sucursalId: 3 })).status, 404);

  const vendedor = await entrar(app, 'vendedor');
  const t = await admin.post(`${API}/usuarios/vendedor/contrasena-temporal`);
  assert.equal(t.status, 200);
  assert.equal(t.headers['cache-control'], 'no-store');
  assert.equal(t.body.contrasenaTemporal.length, 8);
  const bloqueado = await vendedor.get(`${API}/apartados`);
  assert.equal(bloqueado.status, 403, 'la sesión abierta ya no sirve sin cambiar la contraseña');
  assert.equal((await request(app).post(`${API}/sesion`).send({ usuario: 'vendedor', contrasena: 'semilla' })).status, 401);
  assert.equal((await admin.post(`${API}/usuarios/nadie/contrasena-temporal`)).status, 404);
});

test('escenario 9: dos vencimientos bloquean al cliente; GET /clientes lo pone primero; el admin lo desbloquea y puede apartar de nuevo', async () => {
  const { app } = await preparar();
  const cliente = await entrar(app, 'cliente1');
  const admin = await entrar(app, 'admin');
  const folios = [];
  for (const talla of [28, 30]) {
    const a = await cliente.post(`${API}/apartados`).send({ sku: 'DD-1110', sucursalId: 3, talla, pares: 1 });
    assert.equal(a.status, 201);
    folios.push(a.body.apartado.folio);
    assert.equal((await admin.post(`${API}/apartados/${a.body.apartado.folio}/confirmacion`).send({})).status, 200);
    assert.equal((await admin.post(`${API}/apartados/${a.body.apartado.folio}/vencimiento-simulado`).send({})).status, 200);
  }
  assert.equal((await cliente.post(`${API}/apartados`).send({ sku: 'DD-1110', sucursalId: 3, talla: 28, pares: 1 })).status, 403);

  const lista = await admin.get(`${API}/clientes`);
  assert.equal(lista.status, 200);
  const c = lista.body.clientes[0];
  assert.equal(c.usuario, 'cliente1');
  assert.equal(c.bloqueado, true);
  assert.equal(c.incumplimientosActivos, 2);
  assert.deepEqual(c.incumplimientos, folios);
  assert.equal((await admin.get(`${API}/clientes?buscar=418 123 4567`)).body.clientes.length, 1);
  assert.equal((await admin.get(`${API}/clientes?buscar=zzz`)).body.clientes.length, 0);

  const d = await admin.post(`${API}/clientes/cliente1/desbloqueo`).send({});
  assert.equal(d.status, 200);
  assert.equal(d.body.cliente.bloqueado, false);
  assert.equal(d.body.cliente.incumplimientosActivos, 0);
  assert.deepEqual(d.body.cliente.incumplimientos, folios, 'conserva el historial');
  assert.equal((await admin.post(`${API}/clientes/nadie/desbloqueo`).send({})).status, 404);

  const nuevo = await cliente.post(`${API}/apartados`).send({ sku: 'DD-1110', sucursalId: 3, talla: 28, pares: 1 });
  assert.equal(nuevo.status, 201);
});

test('páginas K7, K8 y K9: admin 200 con su contenido; encargado y vendedor "Acceso denegado"; sin sesión "solo personal"', async () => {
  const { app } = await preparar();
  const admin = await entrar(app, 'admin');
  const k9 = await admin.get('/panel/sucursales');
  assert.equal(k9.status, 200);
  assert.match(k9.text, /<h1[^>]*>Sucursales<\/h1>/);
  assert.match(k9.text, /Un producto puede existir en varias sucursales/);
  assert.match(k9.text, /href="\/panel\/inventario\?nuevo=1"/);
  assert.match(k9.text, /Una sucursal inactiva no aparece para apartar ni cuenta en la disponibilidad pública\./);
  assert.match(k9.text, /href="\/panel\/empleados"/);
  assert.match(k9.text, /\/js\/administracion\/sucursales\.js/);
  const d9 = datosDe(k9.text, 'dd-datos-sucursales');
  assert.deepEqual(d9.sucursales.map((s) => s.nombre), ['Don David', 'Cerrada', 'El Inge', 'Her-Vaz']);
  assert.ok(d9.sucursales.every((s) => Array.isArray(s.listaModelos)));

  const k8 = await admin.get('/panel/empleados');
  assert.equal(k8.status, 200);
  assert.match(k8.text, /Solo el administrador crea cuentas de encargado o vendedor\./);
  assert.match(k8.text, /Nuevo empleado/);
  assert.match(k8.text, /dd-formulario__rejilla--dos/);
  assert.match(k8.text, /id="dd-modal-contrasena"/);
  assert.ok(!/<option value="4"/.test(k8.text), 'la sucursal inactiva no se ofrece para empleados nuevos');
  const d8 = datosDe(k8.text, 'dd-datos-empleados');
  assert.equal(d8.empleados.length, 3);
  assert.equal(d8.usuarioActualId, 1);

  const k7 = await admin.get('/panel/clientes?buscar=clienta');
  assert.equal(k7.status, 200);
  assert.match(k7.text, /Clientes y bloqueos/);
  assert.match(k7.text, /Con 2 apartados incumplidos el cliente queda bloqueado para apartar\. Solo el administrador lo desbloquea\./);
  const d7 = datosDe(k7.text, 'dd-datos-clientes');
  assert.equal(d7.buscar, 'clienta');
  assert.deepEqual(d7.clientes.map((c) => c.usuario), ['cliente1']);

  for (const usuario of ['encargado', 'vendedor']) {
    const agente = await entrar(app, usuario);
    for (const ruta of ['/panel/sucursales', '/panel/empleados', '/panel/clientes']) {
      const r = await agente.get(ruta);
      assert.equal(r.status, 403, `${usuario} ${ruta}`);
      assert.match(r.text, /Acceso denegado/);
    }
  }
  const anonimo = await request(app).get('/panel/sucursales');
  assert.equal(anonimo.status, 401);
  assert.match(anonimo.text, /Esta zona es solo para el personal/);
  // El menú del admin ya incluye las tres pantallas.
  assert.match(k9.text, /href="\/panel\/clientes"/);
  assert.match(k9.text, /href="\/panel\/sucursales"[^>]*aria-current="page"|aria-current="page"[^>]*href="\/panel\/sucursales"/);
});

test('"Agregar producto" de una sucursal (`/panel/inventario?nuevo=1&suc=<id>`) abre el alta de Inventario con esa sucursal marcada', async () => {
  const { app } = await preparar();
  const admin = await entrar(app, 'admin');
  const r = await admin.get('/panel/inventario?nuevo=1&suc=3');
  assert.equal(r.status, 200);
  assert.deepEqual(datosDe(r.text, 'dd-datos-inventario').alta, { abrir: true, sucursalId: 3 });
});
