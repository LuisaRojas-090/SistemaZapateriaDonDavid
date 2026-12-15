// Seguridad de la API en modo PostgreSQL (backend/10, "Qué revisa" 6).
// Inyección SQL en buscadores y filtros, CSRF con Origin ajeno, sesión robada tras cerrar sesión, cuenta
// desactivada, límite de intentos, cabeceras, ningún hash ni pila en respuestas y archivos que no son imagen.
//
// Las pruebas de defectos abiertos se marcan con `todo: 'B-xxx'`: se ejecutan y muestran su resultado, pero no
// detienen la suite. Al cerrar el defecto, se quita el `todo`.
import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import request from 'supertest';
import { HAY_BASE, SUC, apartar, cerrarTodo, crearAppPg, esError, guardarResultado, q1, randomUUID, sesion, venta } from './_apoyo.js';

const INYECCIONES = [
  "' OR '1'='1",
  "'; DROP TABLE productos; --",
  "1; DELETE FROM ventas; --",
  "'); SELECT pg_sleep(3); --",
  '" OR ""="',
  "\\'; TRUNCATE usuarios CASCADE; --",
  '%27%20OR%201%3D1--',
  "Her-Vaz' UNION SELECT hash_contrasena FROM usuarios --",
];
const e = encodeURIComponent;
const FUGAS = [/\$2[aby]\$\d\d\$/, /hash_?contrasena/i, /hashContrasena/, /\bat .+\.js:\d+/, /node_modules/, /violates|syntax error|relation "|duplicate key|invalid input syntax|pg_/i, /SECRETO_SESION|DATABASE_URL/];

function sinFugas(r, donde) {
  const texto = typeof r.text === 'string' ? r.text : JSON.stringify(r.body);
  for (const patron of FUGAS) assert.doesNotMatch(texto, patron, `${donde}: la respuesta (${r.status}) contiene ${patron}`);
}

/** Valor de la cookie dd.sid de una respuesta. */
const cookieSesion = (r) => (r.headers['set-cookie'] ?? []).find((c) => c.startsWith('dd.sid='));

if (!HAY_BASE) {
  test.skip('Seguridad · postgres (falta DATABASE_URL_PRUEBAS)');
} else {
  after(cerrarTodo);

  describe('Seguridad · postgres', { concurrency: 1 }, () => {
    test('inyección SQL en buscadores y filtros: sin 500, sin demoras, sin resultados de más, la base intacta', async () => {
      const { app } = await crearAppPg();
      const admin = await sesion(app, 'admin');
      const vend = await sesion(app, 'vendedor');
      const cli = await sesion(app, 'cliente');
      await apartar(cli, { sucursalId: SUC.EL_INGE, talla: 27 });
      assert.equal((await vend.post('/api/v1/ventas').send(venta())).status, 201);
      const conteo = async () => q1(`SELECT (SELECT count(*) FROM productos) || '/' || (SELECT count(*) FROM usuarios) || '/' || (SELECT count(*) FROM ventas)`);
      const antes = await conteo();
      const anon = request(app);
      const rutas = (v) => [
        [anon, `/api/v1/catalogo/productos?buscar=${e(v)}`],
        [anon, `/api/v1/catalogo/productos?marca=${e(v)}&cat=${e(v)}&gen=${e(v)}&mat=${e(v)}`],
        [anon, `/api/v1/catalogo/productos?suc=${e(v)}&tal=${e(v)}&min=${e(v)}&max=${e(v)}&ord=${e(v)}&pagina=${e(v)}`],
        [anon, `/api/v1/catalogo/productos/${e(v)}`],
        [admin, `/api/v1/productos?buscar=${e(v)}&categoria=${e(v)}`],
        [admin, `/api/v1/clientes?buscar=${e(v)}`],
        [admin, `/api/v1/apartados?buscar=${e(v)}&estado=${e(v)}`],
        [admin, `/api/v1/movimientos?tipo=${e(v)}&sucursal=${e(v)}&empleado=${e(v)}&pagina=${e(v)}`],
        [admin, `/api/v1/ventas?desde=${e(v)}&hasta=${e(v)}&sucursal=${e(v)}`],
        [admin, `/api/v1/traspasos?estado=${e(v)}`],
        [admin, `/api/v1/empleados?sucursal=${e(v)}`],
        [admin, `/api/v1/sucursales?activas=${e(v)}`],
        [admin, `/api/v1/informes/reporte?periodo=${e(v)}`],
        [vend, `/api/v1/punto-de-venta/productos?sucursal=${e(v)}`],
      ];
      for (const v of INYECCIONES) {
        for (const [agente, ruta] of rutas(v)) {
          const inicio = performance.now();
          const r = await agente.get(ruta);
          const ms = performance.now() - inicio;
          assert.ok(r.status < 500, `${ruta} → ${r.status} ${r.text.slice(0, 200)}`);
          assert.ok(ms < 2500, `${ruta} tardó ${Math.round(ms)} ms (¿pg_sleep ejecutado?)`);
          sinFugas(r, ruta);
          if (r.status >= 400) esError(r, r.status);
        }
        // Buscar con una comilla no devuelve "todo".
        const b = await anon.get(`/api/v1/catalogo/productos?buscar=${e(v)}`);
        assert.equal(b.body.total, 0, `buscar=${v} devolvió ${b.body.total} modelos`);
        const c = await admin.get(`/api/v1/clientes?buscar=${e(v)}`);
        assert.equal(c.body.clientes.length, 0, `clientes buscar=${v}`);
        // En los cuerpos: inicio de sesión, alta de cliente y de sucursal.
        const s = await anon.post('/api/v1/sesion').send({ usuario: `admin${v}`.slice(0, 30), contrasena: v });
        assert.ok([400, 401].includes(s.status), `login ${s.status}`);
        sinFugas(s, 'POST /sesion');
      }
      const suc = await admin.post('/api/v1/sucursales').send({ nombre: "O'Higgins; DROP TABLE x" });
      assert.equal(suc.status, 201);
      assert.equal(suc.body.sucursal.nombre, "O'Higgins; DROP TABLE x");
      assert.equal(await conteo(), antes);
      assert.equal(await q1('SELECT count(*)::int FROM sucursales'), 5);
    });

    test('CSRF: Origin ajeno en peticiones que cambian datos → 403 (sin_permiso) y nada cambia', { todo: 'B-002: el montaje de seguridad de 09 no está aplicado en src/app.js' }, async () => {
      const { app } = await crearAppPg();
      const vend = await sesion(app, 'vendedor');
      const ajeno = 'https://malicioso.example';
      esError(await request(app).post('/api/v1/sesion').set('Origin', ajeno).send({ usuario: 'admin', contrasena: 'semilla' }), 403, 'sin_permiso');
      esError(await vend.post('/api/v1/ventas').set('Origin', ajeno).send(venta()), 403, 'sin_permiso');
      esError(await vend.post('/api/v1/ventas').set('Referer', `${ajeno}/x`).send(venta()), 403, 'sin_permiso');
      esError(await vend.delete('/api/v1/sesion').set('Origin', 'null'), 403, 'sin_permiso');
      assert.equal(await q1('SELECT count(*)::int FROM ventas'), 0);
      // El mismo sitio sí pasa.
      const host = (await vend.get('/api/v1/sesion')).request.host;
      assert.equal((await vend.post('/api/v1/ventas').set('Origin', `http://${host}`).send(venta())).status, 201);
    });

    test('CSRF (lo que sí protege hoy): cookie SameSite=Lax y HttpOnly; formulario sin cookie no tiene sesión', async () => {
      const { app } = await crearAppPg();
      const r = await request(app).post('/api/v1/sesion').send({ usuario: 'vendedor', contrasena: 'semilla' });
      const c = cookieSesion(r);
      assert.ok(c, 'cookie dd.sid');
      assert.match(c, /HttpOnly/i);
      assert.match(c, /SameSite=Lax/i);
      assert.doesNotMatch(c, /Domain=/i);
      // Una página ajena no puede leer la cookie, y sin cookie la petición no tiene sesión.
      esError(await request(app).post('/api/v1/ventas').set('Origin', 'https://malicioso.example').send(venta()), 401, 'no_autenticado');
    });

    test('sesión robada: tras cerrar sesión la cookie ya no sirve; el id cambia al iniciar sesión', async () => {
      const { app } = await crearAppPg();
      const r = await request(app).post('/api/v1/sesion').send({ usuario: 'admin', contrasena: 'semilla' });
      const cookie = cookieSesion(r).split(';')[0];
      assert.equal((await request(app).get('/api/v1/sesion').set('Cookie', cookie)).status, 200);
      assert.equal((await request(app).delete('/api/v1/sesion').set('Cookie', cookie)).status, 204);
      esError(await request(app).get('/api/v1/sesion').set('Cookie', cookie), 401, 'no_autenticado');
      esError(await request(app).get('/api/v1/clientes').set('Cookie', cookie), 401, 'no_autenticado');
      assert.equal(await q1("SELECT count(*)::int FROM sesiones WHERE sess::text LIKE '%\"usuario\":\"admin\"%'"), 0);
      // Fijación de sesión: una cookie previa no sobrevive al inicio de sesión.
      const r2 = await request(app).post('/api/v1/sesion').set('Cookie', cookie).send({ usuario: 'admin', contrasena: 'semilla' });
      assert.notEqual(cookieSesion(r2).split(';')[0], cookie);
      // Una cookie inventada o sin firma no da sesión.
      esError(await request(app).get('/api/v1/sesion').set('Cookie', 'dd.sid=s%3Ainventada.firma'), 401, 'no_autenticado');
    });

    test('cuenta desactivada: la sesión abierta deja de servir y no puede volver a entrar (M-AUT-10)', async () => {
      const { app } = await crearAppPg();
      const vend = await sesion(app, 'vendedor');
      const admin = await sesion(app, 'admin');
      assert.equal((await admin.delete('/api/v1/empleados/vendedor')).status, 204);
      // 401 (el tipo exacto se revisa en la prueba de B-003) y ninguna venta.
      assert.equal((await vend.get('/api/v1/sesion')).status, 401);
      assert.equal((await vend.post('/api/v1/ventas').send(venta())).status, 401);
      assert.equal(await q1('SELECT count(*)::int FROM ventas'), 0);
      esError(await request(app).post('/api/v1/sesion').send({ usuario: 'vendedor', contrasena: 'semilla' }), 403, 'sin_permiso', 'Esta cuenta está desactivada.');
      esError(await request(app).post('/api/v1/sesion').send({ usuario: 'inactivo', contrasena: 'semilla' }), 403, 'sin_permiso', 'Esta cuenta está desactivada.');
      // Contraseña temporal: revoca las sesiones del usuario.
      const cli = await sesion(app, 'cliente');
      assert.equal((await admin.post('/api/v1/usuarios/cliente1/contrasena-temporal')).status, 200);
      assert.equal((await cli.get('/api/v1/mis-apartados')).status, 401);
    });

    test('cuenta desactivada con sesión abierta → 401 no_autenticado (guardias.md §1), no sesion_expirada (M-AUT-09)', { todo: 'B-003' }, async () => {
      const { app } = await crearAppPg();
      const vend = await sesion(app, 'vendedor');
      const admin = await sesion(app, 'admin');
      assert.equal((await admin.delete('/api/v1/empleados/vendedor')).status, 204);
      const r = await vend.get('/api/v1/sesion');
      esError(r, 401, 'no_autenticado');
      assert.notEqual(r.body.error.mensaje, 'Tu sesión expiró por inactividad. Inicia sesión de nuevo.');
    });

    test('límite de intentos: 5 fallos (IP + usuario) → 429 M-AUT-02, también con la contraseña buena y en otra instancia', async () => {
      const { app } = await crearAppPg();
      const intento = (a, contrasena = 'mala') => request(a).post('/api/v1/sesion').send({ usuario: 'encargado', contrasena });
      for (let i = 0; i < 5; i += 1) esError(await intento(app), 401, 'no_autenticado', 'Usuario o contraseña incorrectos.');
      const r = esError(await intento(app), 429, 'demasiadas_peticiones', 'Demasiados intentos. Espera 15 minutos e inténtalo de nuevo.');
      assert.ok(r);
      esError(await intento(app, 'semilla'), 429, 'demasiadas_peticiones');
      // El límite está en PostgreSQL: otra instancia del servidor también lo aplica.
      const otra = await crearAppPg({ reiniciarBase: false });
      esError(await intento(otra.app, 'semilla'), 429, 'demasiadas_peticiones');
      // Otro usuario desde la misma IP no está bloqueado.
      assert.equal((await request(app).post('/api/v1/sesion').send({ usuario: 'admin', contrasena: 'semilla' })).status, 200);
      // El formulario HTML también cuenta.
      const f = await request(app).post('/iniciar-sesion').type('form').send({ usuario: 'encargado', contrasena: 'semilla' });
      assert.ok([429, 200].includes(f.status) && !/panel\/informes/.test(f.headers.location ?? ''), `formulario: ${f.status} ${f.headers.location}`);
    });

    test('cabeceras de seguridad en páginas y API; sin X-Powered-By; API sin caché', async () => {
      const { app } = await crearAppPg();
      for (const ruta of ['/', '/catalogo', '/iniciar-sesion', '/api/v1/salud', '/api/v1/catalogo/productos']) {
        const r = await request(app).get(ruta);
        assert.ok(r.status < 400, `${ruta} ${r.status}`);
        const csp = r.headers['content-security-policy'] ?? '';
        for (const d of ["default-src 'self'", "script-src 'self'", "object-src 'none'", "frame-ancestors 'none'", "base-uri 'self'"]) {
          assert.ok(csp.includes(d), `${ruta}: CSP sin ${d}`);
        }
        assert.doesNotMatch(csp, /unsafe-eval/);
        assert.doesNotMatch(csp.match(/script-src[^;]*/)?.[0] ?? '', /unsafe-inline/);
        assert.equal(r.headers['x-content-type-options'], 'nosniff', ruta);
        assert.ok(r.headers['x-frame-options'], `${ruta}: X-Frame-Options`);
        assert.ok(r.headers['referrer-policy'], `${ruta}: Referrer-Policy`);
        assert.equal(r.headers['x-powered-by'], undefined, ruta);
      }
      // Informativo (la §11 no lo exige): qué respuestas de la API con datos personales llevan Cache-Control.
      const admin = await sesion(app, 'admin');
      const cache = {};
      for (const ruta of ['/api/v1/sesion', '/api/v1/clientes', '/api/v1/empleados', '/api/v1/informes/resumen', '/api/v1/punto-de-venta/productos', '/api/v1/apartados']) {
        cache[ruta] = (await admin.get(ruta)).headers['cache-control'] ?? '(sin cabecera)';
      }
      guardarResultado('cache-control.json', cache);
    });

    test('ninguna respuesta trae hashes, pilas ni textos de PostgreSQL (incluidos errores provocados)', async () => {
      const { app } = await crearAppPg();
      const admin = await sesion(app, 'admin');
      const anon = request(app);
      const respuestas = [
        ['POST /sesion', await anon.post('/api/v1/sesion').send({ usuario: 'admin', contrasena: 'semilla' })],
        ['GET /sesion', await admin.get('/api/v1/sesion')],
        ['GET /empleados', await admin.get('/api/v1/empleados')],
        ['GET /clientes', await admin.get('/api/v1/clientes')],
        ['POST /empleados', await admin.post('/api/v1/empleados').send({ nombre: 'Nuevo Empleado', usuario: 'nuevo.emp', rol: 'vendedor', sucursal: 2 })],
        ['POST /clientes', await request.agent(app).post('/api/v1/clientes').send({ nombre: 'Nuevo Cliente', usuario: 'nuevo.cli', telefono: '4181112233', contrasena: 'secreta1' })],
        ['PATCH /empleados', await admin.patch('/api/v1/empleados/vendedor').send({ sucursalId: 3 })],
        ['JSON mal formado', await admin.post('/api/v1/ventas').set('Content-Type', 'application/json').send('{"a":')],
        ['id enorme', await admin.patch('/api/v1/sucursales/99999999999999999999').send({ activa: false })],
        ['id con exponente', await admin.patch('/api/v1/sucursales/1e400').send({ activa: false })],
        ['byte nulo en SKU', await anon.get('/api/v1/catalogo/productos/DD%001110')],
        ['byte nulo en buscar', await admin.get('/api/v1/clientes?buscar=a%00b')],
        ['UTF-8 inválido', await anon.get('/api/v1/catalogo/productos?buscar=%C3%28')],
        ['talla enorme', await admin.get('/api/v1/punto-de-venta/productos?sucursal=2147483648')],
        ['venta con talla enorme', await admin.post('/api/v1/ventas').send(venta({ sucursalId: 2, partidas: [{ sku: 'DD-1110', talla: 1e12, pares: 1 }] }))],
        ['ruta inexistente', await anon.get('/api/v1/no-existe')],
        ['folio raro', await admin.post('/api/v1/apartados/AP-%27%3B/confirmacion').send({})],
      ];
      const fallas = [];
      for (const [donde, r] of respuestas) {
        try {
          sinFugas(r, donde);
          if (r.status >= 400) esError(r, r.status);
          if (r.status >= 500) assert.equal(r.body.error.mensaje, 'Ocurrió un error inesperado. Inténtalo de nuevo.');
        } catch (error) {
          fallas.push(`${donde}: ${r.status} ${error.message.split('\n')[0]}`);
        }
      }
      assert.deepEqual(fallas, []);
      const cincos = respuestas.filter(([, r]) => r.status >= 500).map(([d, r]) => `${d}=${r.status}`);
      assert.deepEqual(cincos, [], `entradas inválidas que terminan en 500 (deberían ser 400/404): ${cincos.join(', ')}`);
    });

    test('byte nulo (\\u0000) en campos de texto del cuerpo → 400 de validación, no 500', { todo: 'B-004' }, async () => {
      const { app } = await crearAppPg();
      const admin = await sesion(app, 'admin');
      const casos = [
        ['POST /sucursales', () => admin.post('/api/v1/sucursales').send({ nombre: 'Nueva\u0000Sucursal' })],
        ['POST /clientes', () => request.agent(app).post('/api/v1/clientes').send({ nombre: 'Ana\u0000 López', usuario: 'ana.nul', telefono: '4181112233', contrasena: 'secreta1' })],
        ['POST /productos', () => admin.post('/api/v1/productos').send({ sku: 'QA-NUL', nombre: 'Modelo\u0000QA', marca: 'Yukon', categoria: 'Casual', genero: 'Unisex', precio: 100, sucursales: [1], filas: [{ talla: 26, pares: { 1: 1 } }] })],
        ['POST /traspasos', () => admin.post('/api/v1/traspasos').send({ origen: 1, destino: 3, sku: 'DD-1110', talla: 27, pares: 1, nota: 'a\u0000b' })],
      ];
      const cincos = [];
      for (const [donde, enviar] of casos) {
        const r = await enviar();
        sinFugas(r, donde);
        if (r.status >= 500) cincos.push(`${donde}=${r.status}`);
      }
      assert.deepEqual(cincos, []);
    });

    test('foto: texto con extensión .jpg, SVG con .png y archivo > 2 MB → 400 M-PR-09; nada se guarda', async () => {
      const { app } = await crearAppPg();
      const admin = await sesion(app, 'admin');
      const casos = [
        ['texto.jpg', Buffer.from('esto no es una imagen'), 'image/jpeg'],
        ['script.jpg', Buffer.from('<script>alert(1)</script>'), 'image/jpeg'],
        ['dibujo.png', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), 'image/png'],
        ['ejecutable.webp', Buffer.from('MZ\x90\x00\x03\x00\x00\x00'), 'image/webp'],
        ['grande.jpg', Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(2 * 1024 * 1024 + 10)]), 'image/jpeg'],
      ];
      for (const [nombre, contenido, tipo] of casos) {
        const r = await admin.put('/api/v1/productos/DD-1110/fotos/2').attach('foto', contenido, { filename: nombre, contentType: tipo });
        const err = esError(r, 400, 'validacion');
        assert.equal(err.campos.foto, 'La imagen debe ser JPEG, PNG o WebP de hasta 2 MB.', nombre);
      }
      assert.equal(await q1("SELECT count(*)::int FROM fotos_producto WHERE sku = 'DD-1110' AND ranura = 2"), 0);
      // Ranura fuera de 0–3 y SKU inexistente.
      const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
      const r4 = await admin.put('/api/v1/productos/DD-1110/fotos/4').attach('foto', png, { filename: 'a.png', contentType: 'image/png' });
      assert.ok([400, 404].includes(r4.status), `ranura 4: ${r4.status}`);
      esError(await admin.put('/api/v1/productos/NO-EXISTE/fotos/0').attach('foto', png, { filename: 'a.png', contentType: 'image/png' }), 404, 'no_encontrado');
      // Una foto válida sí se guarda y se sirve como imagen.
      const ok = await admin.put('/api/v1/productos/DD-1110/fotos/0').attach('foto', png, { filename: 'a.png', contentType: 'image/png' });
      assert.equal(ok.status, 200, JSON.stringify(ok.body));
      const url = ok.body.fotos[0];
      const img = await request(app).get(url);
      assert.equal(img.status, 200);
      assert.match(img.headers['content-type'], /^image\//);
      assert.equal(img.headers['x-content-type-options'], 'nosniff');
    });

    test('cuerpo JSON de más de 1 MB → 413 con el formato de la §11', { todo: 'B-002: cuerpoDemasiadoGrande de 09 no está montado' }, async () => {
      const { app } = await crearAppPg();
      const r = await request(app).post('/api/v1/sesion').send({ usuario: 'admin', contrasena: 'x'.repeat(1.1 * 1024 * 1024) });
      esError(r, 413, 'validacion');
    });

    test('límite general de la API (300/min por IP) → 429 demasiadas_peticiones', { todo: 'B-002: limiteApi de 09 no está montado' }, async () => {
      const { app } = await crearAppPg();
      let ultimo;
      for (let i = 0; i < 305; i += 1) ultimo = await request(app).get('/api/v1/catalogo/filtros');
      esError(ultimo, 429, 'demasiadas_peticiones');
    });

    test('idOperacion de otro usuario no se reutiliza para leer su resultado (venta ajena)', { todo: 'B-005' }, async () => {
      const { app } = await crearAppPg();
      const admin = await sesion(app, 'admin');
      const id = randomUUID();
      const r1 = await admin.post('/api/v1/ventas').send(venta({ idOperacion: id }));
      assert.equal(r1.status, 201);
      const vend = await sesion(app, 'vendedor');
      const r2 = await vend.post('/api/v1/ventas').send(venta({ idOperacion: id }));
      assert.ok(r2.status >= 400, `otro usuario repite el idOperacion: ${r2.status} ${JSON.stringify(r2.body).slice(0, 200)}`);
      esError(r2, r2.status);
      assert.equal(await q1('SELECT count(*)::int FROM ventas'), 1);
    });
  });
}
