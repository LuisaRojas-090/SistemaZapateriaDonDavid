// Navegación (05): layouts, menú por rol, "Trabajando en", redirecciones y páginas de error.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { PANTALLAS } from '../../../src/dominio/permisos.js';
import { crearAppDePrueba, entrar, contar } from './_app.js';

async function preparar(t, opciones) {
  const p = await crearAppDePrueba(opciones);
  t.after(p.limpiar);
  return p;
}

async function agenteCon(app, usuario) {
  const agente = request.agent(app);
  const r = await entrar(agente, usuario);
  assert.equal(r.status, 303, `inicia sesión ${usuario}`);
  return agente;
}

/** Títulos de los enlaces de la barra del panel (≥ 1280 px), en orden. */
const enlacesBarra = (html) => [...html.matchAll(/class="dd-barra-panel__enlace" href="([^"]+)"[^>]*>([^<]+)</g)].map((m) => [m[1], m[2]]);
/** Enlaces de la cuadrícula del menú (< 1280 px). */
const enlacesMenu = (html) => [...html.matchAll(/class="dd-menu-panel__enlace" href="([^"]+)"/g)].map((m) => m[1]);

const ESPERADO = {
  admin: ['informes', 'inventario', 'punto-de-venta', 'apartados', 'movimientos', 'traspasos', 'clientes', 'empleados', 'sucursales'],
  encargado: ['informes', 'inventario', 'punto-de-venta', 'apartados', 'movimientos', 'traspasos'],
  vendedor: ['punto-de-venta', 'apartados', 'movimientos', 'traspasos'],
};

// ---------------- Redirecciones ----------------

test('/panel lleva a la pantalla inicial del rol; sin sesión de personal → "solo personal" (401)', async (t) => {
  const { app } = await preparar(t);
  for (const [usuario, destino] of [['admin', '/panel/informes'], ['encargado', '/panel/informes'], ['vendedor', '/panel/punto-de-venta']]) {
    const agente = await agenteCon(app, usuario);
    for (const ruta of ['/panel', '/panel/']) {
      const r = await agente.get(ruta);
      assert.equal(r.status, 303, `${usuario} ${ruta}`);
      assert.equal(r.headers.location, destino);
    }
  }
  const anonimo = await request(app).get('/panel');
  assert.equal(anonimo.status, 401);
  assert.match(anonimo.text, /Esta zona es solo para el personal\. Inicia sesión con una cuenta autorizada\./);
  assert.match(anonimo.text, /href="\/iniciar-sesion\?siguiente=%2Fpanel"/);
  const cliente = await agenteCon(app, 'cliente1');
  assert.equal((await cliente.get('/panel')).status, 401);
});

test('personal en /iniciar-sesion con sesión → su pantalla inicial', async (t) => {
  const { app } = await preparar(t);
  const vendedor = await agenteCon(app, 'vendedor');
  const r = await vendedor.get('/iniciar-sesion');
  assert.equal(r.headers.location, '/panel/punto-de-venta');
});

test('contraseña temporal pendiente: /panel → /cambiar-contrasena', async (t) => {
  const { app } = await preparar(t, { temporales: true });
  const agente = request.agent(app);
  await entrar(agente, 'encargado');
  const r = await agente.get('/panel');
  assert.equal(r.status, 303);
  assert.equal(r.headers.location, '/cambiar-contrasena');
});

// ---------------- Menú del panel por rol ----------------

test('cada rol ve exactamente sus pantallas de la §4.1, en ese orden, en la barra y en el menú', async (t) => {
  const { app } = await preparar(t);
  for (const [usuario, claves] of Object.entries(ESPERADO)) {
    const agente = await agenteCon(app, usuario);
    const inicial = usuario === 'vendedor' ? '/panel/punto-de-venta' : '/panel/informes';
    const r = await agente.get(inicial);
    assert.equal(r.status, 200, usuario);
    const esperadas = claves.map((c) => PANTALLAS.find((p) => p.clave === c));
    assert.deepEqual(enlacesBarra(r.text), esperadas.map((p) => [p.ruta, p.titulo]), `barra de ${usuario}`);
    assert.deepEqual(enlacesMenu(r.text), esperadas.map((p) => p.ruta), `menú de ${usuario}`);
    // íconos de PANTALLAS en la cuadrícula
    for (const p of esperadas) assert.match(r.text, new RegExp(`href="${p.ruta}"[^>]*>(<[^>]+>)*[^<]*${p.icono}`), `ícono ${p.icono}`);
  }
});

test('enlace activo con aria-current="page" (barra y menú) y nombre de la pantalla actual', async (t) => {
  const { app } = await preparar(t);
  const admin = await agenteCon(app, 'admin');
  const r = await admin.get('/panel/traspasos');
  assert.equal(contar(r.text, 'aria-current="page"'), 2);
  assert.match(r.text, /class="dd-barra-panel__enlace" href="\/panel\/traspasos" aria-current="page">Traspasos</);
  assert.match(r.text, /class="dd-menu-panel__enlace" href="\/panel\/traspasos" aria-current="page"><span class="[^"]*dd-icono--relleno/);
  assert.match(r.text, /class="dd-barra-panel__actual[^"]*"[^>]*>Traspasos</);
  assert.match(r.text, /<title>traspasos · Zapatería Don David<\/title>/);
});

test('chip "Nombre · Rol", "Trabajando en" (encargado/vendedor) y "Todas las sucursales" (admin)', async (t) => {
  const { app } = await preparar(t);
  const admin = await agenteCon(app, 'admin');
  const a = (await admin.get('/panel/informes')).text;
  assert.match(a, /Administrador · Administrador/);
  assert.match(a, /Todas las sucursales/);
  assert.doesNotMatch(a, /data-dd-trabajando-en/);

  const vendedor = await agenteCon(app, 'vendedor');
  const v = (await vendedor.get('/panel/punto-de-venta')).text;
  assert.match(v, /Vendedor El Inge · Vendedor/);
  assert.doesNotMatch(v, /Todas las sucursales/);
  assert.equal(contar(v, 'data-dd-trabajando-en'), 2, 'barra y menú');
  assert.match(v, /<label class="dd-trabajando-en__etiqueta" for="dd-trabajando-en-barra">/);
  assert.match(v, /<label class="dd-trabajando-en__etiqueta" for="dd-trabajando-en-menu">/);
  // opciones: sucursales activas + la actual (la inactiva "Cerrada" no aparece); seleccionada la de trabajo
  const opciones = [...v.split('id="dd-trabajando-en-barra"')[1].split('</select>')[0].matchAll(/<option value="(\d+)"( selected)?>([^<]+)</g)].map((m) => [m[1], Boolean(m[2]), m[3]]);
  assert.deepEqual(opciones, [['1', false, 'Don David'], ['2', true, 'El Inge'], ['3', false, 'Her-Vaz']]);
  assert.match(v, /src="\/js\/navegacion\/panel\.js"/);
});

test('"Trabajando en": tras el PUT la barra muestra la nueva sucursal (D-07)', async (t) => {
  const { app } = await preparar(t);
  const vendedor = await agenteCon(app, 'vendedor');
  const r = await vendedor.put('/api/v1/sesion/sucursal-trabajo').send({ sucursalId: 3 });
  assert.equal(r.status, 200);
  const v = (await vendedor.get('/panel/punto-de-venta')).text;
  assert.match(v.split('id="dd-trabajando-en-barra"')[1], /^[^]*?<option value="3" selected>Her-Vaz</);
});

test('"Cerrar sesión" = POST /cerrar-sesion con la confirmación de la §8.2', async (t) => {
  const { app } = await preparar(t);
  const encargado = await agenteCon(app, 'encargado');
  const html = (await encargado.get('/panel/inventario')).text;
  assert.equal(contar(html, 'action="/cerrar-sesion"'), 2, 'barra y menú');
  assert.match(html, /data-dd-confirmar="¿Estás seguro de cerrar sesión\?"/);
  const salir = await encargado.post('/cerrar-sesion');
  assert.equal(salir.headers.location, '/iniciar-sesion');
});

test('botón de menú accesible (< 1280 px): aria-expanded, aria-controls y panel oculto', async (t) => {
  const { app } = await preparar(t);
  const admin = await agenteCon(app, 'admin');
  const html = (await admin.get('/panel/informes')).text;
  assert.match(html, /<button type="button" class="[^"]*dd-barra-panel__menu" aria-expanded="false" aria-controls="dd-menu-panel"/);
  assert.match(html, /<div class="dd-menu-panel" id="dd-menu-panel" data-dd-menu-panel hidden>/);
});

// ---------------- Accesibilidad y estructura comunes ----------------

test('un solo botón de accesibilidad por página, en la barra o flotante en el layout simple', async (t) => {
  const { app } = await preparar(t);
  const admin = await agenteCon(app, 'admin');
  const paginas = [
    ['panel', await admin.get('/panel/informes'), false],
    ['publico (personal)', await admin.get('/catalogo'), false],
    ['publico (anónimo)', await request(app).get('/catalogo'), false],
    ['simple', await request(app).get('/dev/navegacion/simple'), true],
    ['404', await request(app).get('/no-existe'), true],
    ['403', await (await agenteCon(app, 'vendedor')).get('/panel/inventario'), true],
    ['solo personal', await request(app).get('/panel/informes'), true],
  ];
  for (const [nombre, r, flotante] of paginas) {
    assert.equal(contar(r.text, 'data-dd-accesibilidad-raiz'), 1, nombre);
    assert.equal(r.text.includes('dd-accesibilidad--flotante'), flotante, `${nombre}: flotante=${flotante}`);
  }
});

test('todos los layouts: lang, viewport, título, favicon, CSS en orden, saltar al contenido, <main id="contenido"> y sin scripts en línea', async (t) => {
  const { app } = await preparar(t);
  const admin = await agenteCon(app, 'admin');
  for (const r of [await request(app).get('/catalogo'), await admin.get('/panel/informes'), await request(app).get('/dev/navegacion/simple')]) {
    const h = r.text;
    assert.match(h, /^<!DOCTYPE html>\s*<html lang="es">/);
    assert.match(h, /<meta name="viewport" content="width=device-width, initial-scale=1">/);
    assert.match(h, /<title>[^<]+ · Zapatería Don David<\/title>/);
    assert.match(h, /<link rel="icon" href="\/img\/favicon-32\.png"/);
    assert.ok(h.indexOf('accesibilidad-inicial.js') < h.indexOf('bootstrap.min.css'), 'tamaño de texto antes de pintar');
    assert.ok(h.indexOf('/css/componentes.css') < h.indexOf('/css/navegacion.css'));
    assert.match(h, /Material\+Symbols\+Rounded[^"]*display=block/);
    assert.match(h, /<a class="dd-saltar" href="#contenido">Saltar al contenido<\/a>/);
    assert.match(h, /<main id="contenido" tabindex="-1"/);
    assert.match(h, /src="\/js\/ui\/iniciar\.js"/);
    assert.doesNotMatch(h, /<script>|<script(?![^>]*\bsrc=)[^>]*>|onclick=/, 'sin scripts en línea (CSP)');
  }
});

test('el aviso de 04 (res.locals.aviso) se pinta como toast en los layouts', async (t) => {
  const { app } = await preparar(t);
  const admin = await agenteCon(app, 'admin');
  await admin.post('/cambiar-contrasena').type('form').send({ actual: 'semilla', nueva: 'nueva123', confirmacion: 'nueva123' });
  const r = await admin.get('/panel/informes');
  assert.match(r.text, /<div hidden data-dd-toast="Contraseña actualizada" data-dd-toast-tono="exito"><\/div>/);
  assert.doesNotMatch((await admin.get('/panel/informes')).text, /data-dd-toast=/, 'se consume una vez');
});

// ---------------- Layout público ----------------

test('público sin sesión: enlaces, activo en dorado, "Entrar" con `siguiente` y barra inferior (escenario 3)', async (t) => {
  const { app } = await preparar(t);
  const r = await request(app).get('/producto/DD-1110?suc=3');
  assert.equal(r.status, 200);
  const h = r.text;
  assert.match(h, /<body class="dd-layout-publico dd-con-barra-inferior">/);
  assert.match(h, /href="\/catalogo" aria-current="page">Catálogo</);
  assert.match(h, /href="\/"\s*>Inicio<|href="\/">Inicio</);
  assert.match(h, />Mis apartados</);
  assert.match(h, /class="btn btn-dd-acento dd-barra__boton" href="\/iniciar-sesion\?siguiente=%2Fproducto%2FDD-1110%3Fsuc%3D3"/);
  // barra inferior: 4 accesos, el activo con ícono relleno, "Cuenta" a iniciar sesión
  const barra = h.split('class="dd-barra-inferior"')[1].split('</nav>')[0];
  assert.deepEqual([...barra.matchAll(/<span>([^<]+)<\/span><\/(a|button)>/g)].map((m) => m[1]), ['Inicio', 'Catálogo', 'Apartados', 'Cuenta']);
  assert.match(barra, /href="\/catalogo" aria-current="page"><span class="[^"]*dd-icono--relleno[^"]*"[^>]*>storefront/);
  assert.match(barra, /href="\/iniciar-sesion\?siguiente=[^"]+"><span[^>]*>account_circle/);
  assert.match(h, /Zapatería Don David · Sin venta en línea/);
  assert.doesNotMatch(h, /action="\/cerrar-sesion"/);
});

test('público con sesión: cliente sin "Panel"; personal con "Panel" a su pantalla inicial; menú de cuenta', async (t) => {
  const { app } = await preparar(t);
  const cliente = await agenteCon(app, 'cliente1');
  const c = (await cliente.get('/catalogo')).text;
  assert.doesNotMatch(c, />Panel</);
  assert.match(c, /cliente1<\/span><\/button>/);
  assert.match(c, /href="\/cambiar-contrasena"/);
  assert.match(c, /<span class="dd-completo">Salir<\/span>/);
  assert.doesNotMatch(c, /Entrar</);

  const vendedor = await agenteCon(app, 'vendedor');
  const v = (await vendedor.get('/catalogo')).text;
  assert.match(v, /class="btn btn-dd-claro dd-barra__boton" href="\/panel\/punto-de-venta">/);
  assert.match(v, /class="dropdown-item" href="\/panel\/punto-de-venta">/, 'Panel también en la barra inferior');
});

test('público: opciones contenedor, pie y activo declarados por la página', async (t) => {
  const { app } = await preparar(t);
  const h = (await request(app).get('/portada-demo')).text;
  assert.match(h, /<main id="contenido" tabindex="-1" class="dd-contenido">/);
  assert.doesNotMatch(h, /Sin venta en línea/);
  assert.match(h, /href="\/" aria-current="page">Inicio</);
  assert.match(h, /<a class="btn btn-dd-acento dd-barra__boton" href="\/iniciar-sesion\?siguiente=%2Fportada-demo">/);
});

// ---------------- Páginas de error ----------------

test('escenario 15 (página): vendedor en /panel/inventario → 403 Acceso denegado con "Ir a mi pantalla"', async (t) => {
  const { app } = await preparar(t);
  const vendedor = await agenteCon(app, 'vendedor');
  const r = await vendedor.get('/panel/inventario');
  assert.equal(r.status, 403);
  assert.match(r.text, /<title>Acceso denegado · Zapatería Don David<\/title>/);
  assert.match(r.text, />Acceso denegado<\/h1>/);
  assert.match(r.text, /Tu rol \(Vendedor\) no tiene permiso para ver Inventario\./);
  assert.match(r.text, /href="\/panel\/punto-de-venta"><span[^>]*>arrow_forward<\/span>\s*<span>Ir a mi pantalla<\/span>/);
  assert.match(r.text, />block</, 'ícono');
  const encargado = await agenteCon(app, 'encargado');
  const e = await encargado.get('/panel/clientes');
  assert.equal(e.status, 403);
  assert.match(e.text, /Tu rol \(Encargado\) no tiene permiso para ver Clientes\./);
});

test('404: "No encontramos esta página" con Inicio y Catálogo; personal → "Ir a mi pantalla"; texto propio del módulo', async (t) => {
  const { app } = await preparar(t);
  const r = await request(app).get('/no-existe').set('Accept', 'text/html');
  assert.equal(r.status, 404);
  assert.match(r.text, />No encontramos esta página<\/h1>/);
  assert.match(r.text, /href="\/"><span[^>]*>home<\/span>\s*<span>Inicio<\/span>/);
  assert.match(r.text, /href="\/catalogo"><span[^>]*>storefront<\/span>\s*<span>Catálogo<\/span>/);
  assert.doesNotMatch(r.text, /No encontramos lo que buscas/);
  const admin = await agenteCon(app, 'admin');
  const p = await admin.get('/panel/no-existe');
  assert.equal(p.status, 404);
  assert.match(p.text, /href="\/panel\/informes"><span[^>]*>arrow_forward<\/span>\s*<span>Ir a mi pantalla<\/span>/);
  const modelo = await request(app).get('/producto/NO');
  assert.equal(modelo.status, 404);
  assert.match(modelo.text, /Modelo no encontrado\./);
  const api = await request(app).get('/api/v1/no-existe');
  assert.equal(api.status, 404);
  assert.equal(api.body.error.tipo, 'no_encontrado');
});

test('500: "Algo salió mal" + "Reintentar", sin detalles técnicos', async (t) => {
  const { app } = await preparar(t);
  const original = console.error;
  console.error = () => {};
  t.after(() => { console.error = original; });
  const r = await request(app).get('/dev/navegacion/error?x=1');
  assert.equal(r.status, 500);
  assert.match(r.text, />Algo salió mal<\/h1>/);
  assert.match(r.text, /href="\/dev\/navegacion\/error\?x=1"><span[^>]*>restart_alt<\/span>\s*<span>Reintentar<\/span>/);
  assert.doesNotMatch(r.text, /demostración|Error:|at /);
});

test('solo personal: cliente con sesión ve también "Catálogo"; sesión expirada lleva expirada=1', async (t) => {
  const { app, reloj } = await preparar(t);
  const cliente = await agenteCon(app, 'cliente1');
  const c = await cliente.get('/panel/informes');
  assert.equal(c.status, 401);
  assert.match(c.text, />Solo personal<\/h1>/);
  assert.match(c.text, /<span>Catálogo<\/span>/);
  // la API de 04 con sesión vencida responde sesion_expirada; la página del panel redirige a P6 con expirada=1
  const admin = await agenteCon(app, 'admin');
  reloj.avanzar(31 * 60 * 1000);
  const r = await admin.get('/panel/informes');
  assert.equal(r.status, 303);
  assert.match(r.headers.location, /expirada=1/);
});

// ---------------- Motor de layouts ----------------

test('bloques "scripts" y "estilos" de la página; opción tarjeta:false del layout simple', async (t) => {
  const { app } = await preparar(t);
  const h = (await request(app).get('/con-bloques')).text;
  assert.match(h, /<link rel="stylesheet" href="\/css\/navegacion\.css">\s*<link rel="stylesheet" href="\/css\/demo\.css">\s*<\/head>/);
  assert.ok(h.indexOf('/js/ui/iniciar.js') < h.indexOf('/js/demo/pagina.js'), 'los scripts de la página van después de recursos-pie');
  assert.match(h, /<script type="module" src="\/js\/demo\/pagina\.js"><\/script>\s*<script type="module" src="\/js\/demo\/otro\.js"><\/script>/);
  assert.doesNotMatch(h, /dd-tarjeta p-4/);
  assert.match(h, /cuerpo con bloques/);
});

test('una vista sin usarLayout se envía tal cual; res.render con callback recibe la página completa', async (t) => {
  const { app } = await preparar(t);
  assert.equal((await request(app).get('/sin-layout')).text, '<!DOCTYPE html><html><body>sin layout</body></html>');
  const cb = await request(app).get('/con-callback');
  assert.match(cb.text, /^CB:<!DOCTYPE html>/);
  assert.match(cb.text, /dd-barra-publica/);
  // P6 de 04 (layout provisional propio) sigue funcionando igual
  const p6 = await request(app).get('/iniciar-sesion');
  assert.equal(p6.status, 200);
  assert.equal(contar(p6.text, '<!DOCTYPE html>'), 1);
});

test('recurso externo o layout desconocido → 500 (error del programador, no se pinta)', async (t) => {
  const { app } = await preparar(t);
  const original = console.error;
  console.error = () => {};
  t.after(() => { console.error = original; });
  for (const ruta of ['/externo', '/layout-malo']) {
    const r = await request(app).get(ruta);
    assert.equal(r.status, 500, ruta);
    assert.doesNotMatch(r.text, /malo\.example/);
  }
});

test('/dev/navegacion/* no existe en producción', async (t) => {
  const { app } = await preparar(t, { produccion: true });
  for (const ruta of ['/dev/navegacion/publico', '/dev/navegacion/simple', '/dev/navegacion/error']) {
    assert.equal((await request(app).get(ruta)).status, 404, ruta);
  }
});
