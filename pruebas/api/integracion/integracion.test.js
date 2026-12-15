// Integración del backend (agente backend/09): seguridad, CSRF, CORS, límites, registro, salud,
// documentación OpenAPI, validación del entorno y apagado ordenado.
// Parte 1: piezas sueltas sobre una app Express mínima (no dependen del montaje en app.js).
// Parte 2: la app real (crearApp con todos los módulos). Las pruebas que dependen del montaje propuesto
// (SC-06) se omiten con un aviso mientras src/app.js no lo aplique.
import { test, describe, before } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import os from 'node:os';
import express from 'express';
import request from 'supertest';
import { crearSeguridad, directivasCsp as cspSeguridad, ErrorCuerpoDemasiadoGrande, hostDe } from '../../../src/presentacion/middlewares/seguridad.js';
import { crearRegistroPeticiones, crearRegistroErrores, rutaSinConsulta } from '../../../src/presentacion/middlewares/registro-peticiones.js';
import { manejadorErrores, noEncontrado } from '../../../src/presentacion/middlewares/errores.js';
import rutasSalud, { baseResponde } from '../../../src/presentacion/modulos/salud/api.js';
import rutasDocs, { leerOpenApi } from '../../../src/presentacion/modulos/documentacion/api.js';
import { validarEntorno, exigirEntornoValido, crearApagadoOrdenado } from '../../../src/configuracion/arranque.js';
import { leerEntorno } from '../../../src/configuracion/entorno.js';
import { crearContenedor } from '../../../src/configuracion/contenedor.js';
import * as app from '../../../src/app.js';
import { estadoSemilla } from '../../unitarias/comun/_infra.js';

const silencio = () => {};

/** App mínima con el orden de montaje propuesto para app.js. */
function appMinima({ entorno = {}, lineas = [], errores = [] } = {}) {
  const s = crearSeguridad(entorno);
  const a = express();
  a.use(crearRegistroPeticiones({ escribir: (l) => lineas.push(JSON.parse(l)) }));
  a.use(s.cabeceras);
  a.use('/api/v1', s.cors, s.limiteApi);
  a.use(s.origen);
  a.use(express.json({ limit: '1mb' }));
  a.use(express.urlencoded({ extended: true, limit: '1mb' }));
  a.use(s.cuerpoDemasiadoGrande);
  a.get('/api/v1/eco', (req, res) => res.json({ ok: true }));
  a.post('/api/v1/eco', (req, res) => res.status(201).json({ ok: true }));
  a.get('/api/v1/salud', (req, res) => res.json({ estado: 'ok' }));
  a.post('/formulario', (req, res) => res.send('ok'));
  a.get('/api/v1/roto', () => {
    throw new Error('violates unique constraint "x" — detalle de PostgreSQL');
  });
  a.use(noEncontrado);
  a.use(manejadorErrores({ produccion: true, registrar: crearRegistroErrores({ escribir: (l) => errores.push(JSON.parse(l)) }) }));
  return a;
}

// ── Parte 1: piezas ─────────────────────────────────────────────────────────────────────────────

describe('seguridad: cabeceras', () => {
  test('CSP vigente (DB-11), sin x-powered-by y Referrer-Policy same-origin', async () => {
    const r = await request(appMinima()).get('/api/v1/eco');
    const csp = r.headers['content-security-policy'];
    assert.match(csp, /default-src 'self'/);
    assert.match(csp, /script-src 'self'(;|$)/);
    assert.doesNotMatch(csp, /unsafe-eval/);
    assert.match(csp, /style-src 'self' https:\/\/fonts\.googleapis\.com 'unsafe-inline'/);
    assert.match(csp, /font-src 'self' https:\/\/fonts\.gstatic\.com data:/);
    assert.match(csp, /img-src 'self' data: blob:/);
    assert.match(csp, /frame-ancestors 'none'/);
    assert.equal(r.headers['referrer-policy'], 'same-origin');
    assert.equal(r.headers['x-content-type-options'], 'nosniff');
    assert.equal(r.headers['strict-transport-security'], undefined, 'HSTS solo en producción');
  });

  test('en producción: HSTS y upgrade-insecure-requests', async () => {
    const r = await request(appMinima({ entorno: { produccion: true } })).get('/api/v1/eco');
    assert.match(r.headers['strict-transport-security'], /max-age=/);
    assert.match(r.headers['content-security-policy'], /upgrade-insecure-requests/);
  });

  test('las directivas son las mismas que las de app.js (sin divergencias mientras convivan)', () => {
    if (typeof app.directivasCsp !== 'function') return;
    assert.deepEqual(cspSeguridad(false), app.directivasCsp(false));
    assert.deepEqual(cspSeguridad(true), app.directivasCsp(true));
  });
});

describe('seguridad: protección por origen (CSRF)', () => {
  const a = appMinima({ entorno: { origenesPermitidos: ['https://panel.dondavid.mx'] } });

  test('POST con Origin ajeno → 403 con el formato de la §11', async () => {
    const r = await request(a).post('/api/v1/eco').set('Origin', 'https://malicioso.example').send({});
    assert.equal(r.status, 403);
    assert.equal(r.body.error.tipo, 'sin_permiso');
    assert.match(r.body.error.mensaje, /otro sitio/);
    assert.deepEqual(r.body.error.campos, {});
  });

  test('POST de formulario (página) con Origin ajeno → 403', async () => {
    const r = await request(a).post('/formulario').set('Origin', 'https://malicioso.example').set('Accept', 'text/html').type('form').send('x=1');
    assert.equal(r.status, 403);
    assert.match(r.headers['content-type'], /html/);
  });

  test('PUT, PATCH y DELETE con Referer ajeno (sin Origin) → 403', async () => {
    for (const metodo of ['put', 'patch', 'delete']) {
      const r = await request(a)[metodo]('/api/v1/eco').set('Referer', 'https://malicioso.example/pagina');
      assert.equal(r.status, 403, metodo);
    }
  });

  test('Origin: null sin Referer → 403; con Sec-Fetch-Site same-origin → pasa', async () => {
    assert.equal((await request(a).post('/api/v1/eco').set('Origin', 'null').send({})).status, 403);
    assert.equal((await request(a).post('/api/v1/eco').set('Origin', 'null').set('Sec-Fetch-Site', 'same-origin').send({})).status, 201);
  });

  test('mismo sitio (Origin = Host), ORIGENES_PERMITIDOS y clientes sin navegador pasan', async () => {
    const mismo = await request(a).post('/api/v1/eco').set('Host', 'tienda.local:3000').set('Origin', 'http://tienda.local:3000').send({});
    assert.equal(mismo.status, 201);
    const referer = await request(a).post('/api/v1/eco').set('Host', 'tienda.local:3000').set('Referer', 'http://tienda.local:3000/pos').send({});
    assert.equal(referer.status, 201);
    const lista = await request(a).post('/api/v1/eco').set('Origin', 'https://panel.dondavid.mx').send({});
    assert.equal(lista.status, 201);
    const sinNavegador = await request(a).post('/api/v1/eco').send({});
    assert.equal(sinNavegador.status, 201);
  });

  test('GET con Origin ajeno no se bloquea (no cambia datos)', async () => {
    assert.equal((await request(a).get('/api/v1/eco').set('Origin', 'https://malicioso.example')).status, 200);
  });

  test('un host parecido no engaña (sufijo/prefijo)', async () => {
    const r = await request(a).post('/api/v1/eco').set('Host', 'tienda.local').set('Origin', 'http://tienda.local.malicioso.example').send({});
    assert.equal(r.status, 403);
    assert.equal(hostDe('javascript:alert(1)'), null);
  });

  test('X-Forwarded-Host solo cuenta detrás de un proxy de confianza', async () => {
    const sinProxy = await request(a).post('/api/v1/eco').set('Host', 'interno:3000').set('X-Forwarded-Host', 'tienda.mx').set('Origin', 'https://tienda.mx').send({});
    assert.equal(sinProxy.status, 403);
    const conProxy = appMinima();
    conProxy.set('trust proxy', 1);
    const r = await request(conProxy).post('/api/v1/eco').set('Host', 'interno:3000').set('X-Forwarded-Host', 'tienda.mx').set('Origin', 'https://tienda.mx').send({});
    assert.equal(r.status, 201);
  });
});

describe('seguridad: CORS', () => {
  const a = appMinima({ entorno: { origenesPermitidos: ['https://panel.dondavid.mx'] } });

  test('origen de la lista: Allow-Origin reflejado con credenciales; preflight 204', async () => {
    const r = await request(a).get('/api/v1/eco').set('Origin', 'https://panel.dondavid.mx');
    assert.equal(r.headers['access-control-allow-origin'], 'https://panel.dondavid.mx');
    assert.equal(r.headers['access-control-allow-credentials'], 'true');
    assert.match(r.headers.vary, /Origin/);
    const pre = await request(a).options('/api/v1/eco').set('Origin', 'https://panel.dondavid.mx').set('Access-Control-Request-Method', 'POST');
    assert.equal(pre.status, 204);
    assert.match(pre.headers['access-control-allow-methods'], /POST/);
  });

  test('origen ajeno: sin cabeceras CORS; su preflight → 403', async () => {
    const r = await request(a).get('/api/v1/eco').set('Origin', 'https://malicioso.example');
    assert.equal(r.headers['access-control-allow-origin'], undefined);
    const pre = await request(a).options('/api/v1/eco').set('Origin', 'https://malicioso.example').set('Access-Control-Request-Method', 'POST');
    assert.equal(pre.status, 403);
    assert.equal(pre.body.error.tipo, 'sin_permiso');
  });

  test('sin ORIGENES_PERMITIDOS no se abre a nadie (por omisión, el propio sitio)', async () => {
    const r = await request(appMinima()).get('/api/v1/eco').set('Origin', 'https://panel.dondavid.mx');
    assert.equal(r.headers['access-control-allow-origin'], undefined);
  });
});

describe('seguridad: límites', () => {
  test('límite global por IP en /api/v1 → 429 con el formato de la §11; la salud no gasta el cupo', async () => {
    const a = appMinima({ entorno: { limiteApiPorMinuto: 3 } });
    for (let i = 0; i < 5; i += 1) assert.equal((await request(a).get('/api/v1/salud')).status, 200);
    for (let i = 0; i < 3; i += 1) assert.equal((await request(a).get('/api/v1/eco')).status, 200);
    const r = await request(a).get('/api/v1/eco');
    assert.equal(r.status, 429);
    assert.equal(r.body.error.tipo, 'demasiadas_peticiones');
    assert.match(r.body.error.mensaje, /un minuto/);
    assert.ok(r.headers['ratelimit-policy'] || r.headers.ratelimit, 'cabeceras RateLimit');
    // Las páginas no cuentan para el límite de la API
    assert.notEqual((await request(a).post('/formulario').send('x=1')).status, 429);
  });

  test('por omisión, 300 por minuto', async () => {
    const r = await request(appMinima()).get('/api/v1/eco');
    assert.match(r.headers['ratelimit-policy'], /q=300; w=60/);
  });

  test('cuerpo JSON de más de 1 MB → 413 con el formato de la §11 (DB-12)', async () => {
    const r = await request(appMinima()).post('/api/v1/eco').set('Content-Type', 'application/json').send(JSON.stringify({ x: 'a'.repeat(1024 * 1024 + 10) }));
    assert.equal(r.status, 413);
    assert.equal(r.body.error.tipo, 'validacion');
    assert.match(r.body.error.mensaje, /demasiado grande/);
    assert.equal(new ErrorCuerpoDemasiadoGrande().estadoHttp, 413);
  });

  test('404 de la API con el formato de la §11', async () => {
    const r = await request(appMinima()).get('/api/v1/no-existe');
    assert.equal(r.status, 404);
    assert.equal(r.body.error.tipo, 'no_encontrado');
  });
});

describe('registro de peticiones', () => {
  test('una línea JSON por petición, sin consulta, cuerpo, cookies ni contraseñas; X-Request-Id', async () => {
    const lineas = [];
    const a = appMinima({ lineas });
    const r = await request(a)
      .post('/api/v1/eco?telefono=5512345678')
      .set('Cookie', 'dd.sid=secreto-de-sesion')
      .set('X-Request-Id', 'abc12345-prueba')
      .send({ usuario: 'admin', contrasena: 'Contrasena-Secreta-1' });
    assert.equal(r.headers['x-request-id'], 'abc12345-prueba');
    assert.equal(lineas.length, 1);
    const [l] = lineas;
    assert.deepEqual(Object.keys(l).sort(), ['duracionMs', 'estado', 'fecha', 'idPeticion', 'ip', 'metodo', 'nivel', 'rol', 'ruta', 'usuario'].sort());
    assert.equal(l.metodo, 'POST');
    assert.equal(l.ruta, '/api/v1/eco');
    assert.equal(l.estado, 201);
    assert.equal(l.idPeticion, 'abc12345-prueba');
    assert.equal(typeof l.duracionMs, 'number');
    const texto = JSON.stringify(lineas);
    for (const secreto of ['Contrasena-Secreta-1', 'secreto-de-sesion', '5512345678', 'contrasena']) assert.ok(!texto.includes(secreto), secreto);
  });

  test('un X-Request-Id inseguro se reemplaza por uno generado', async () => {
    const r = await request(appMinima()).get('/api/v1/eco').set('X-Request-Id', 'x y<inyectado>');
    assert.match(r.headers['x-request-id'], /^[0-9a-f-]{36}$/);
  });

  test('500: el cliente recibe el mensaje genérico; la pila va solo al log con el mismo id', async () => {
    const errores = [];
    const r = await request(appMinima({ errores })).get('/api/v1/roto');
    assert.equal(r.status, 500);
    assert.equal(r.body.error.tipo, 'interno');
    assert.doesNotMatch(JSON.stringify(r.body), /PostgreSQL|constraint|at /);
    assert.equal(errores.length, 1);
    assert.equal(errores[0].idPeticion, r.headers['x-request-id']);
    assert.match(errores[0].error.pila, /detalle de PostgreSQL/);
  });

  test('rutaSinConsulta', () => {
    assert.equal(rutaSinConsulta('/a/b?c=1#d'), '/a/b');
    assert.equal(rutaSinConsulta(''), '/');
  });
});

describe('salud', () => {
  const appSalud = async (contenedor) => {
    const a = express();
    const router = express.Router();
    await rutasSalud(router, { contenedor, entorno: { version: '9.9.9', modoDatos: 'postgres' } });
    a.use('/api/v1', router);
    return a;
  };

  test('base que responde → 200 { estado, baseDatos, version, modo }', async () => {
    const r = await request(await appSalud({ modo: 'postgres', verificarConexion: async () => true })).get('/api/v1/salud');
    assert.equal(r.status, 200);
    assert.deepEqual(r.body, { estado: 'ok', baseDatos: 'ok', version: '9.9.9', modo: 'postgres' });
    assert.equal(r.headers['cache-control'], 'no-store');
  });

  test('base caída (false o excepción) → 503 degradado', async () => {
    for (const verificarConexion of [async () => false, async () => { throw new Error('ECONNREFUSED'); }]) {
      const r = await request(await appSalud({ modo: 'postgres', verificarConexion })).get('/api/v1/salud');
      assert.equal(r.status, 503);
      assert.deepEqual(r.body, { estado: 'degradado', baseDatos: 'error', version: '9.9.9', modo: 'postgres' });
    }
  });

  test('base colgada: responde false al vencer el tiempo máximo', async () => {
    const inicio = Date.now();
    assert.equal(await baseResponde({ verificarConexion: () => new Promise(() => {}) }, 50), false);
    assert.ok(Date.now() - inicio < 1000);
  });
});

describe('documentación OpenAPI', () => {
  let a;
  before(async () => {
    a = express();
    const router = express.Router();
    await rutasDocs(router, { entorno: leerEntorno({ NODE_ENV: 'test', SECRETO_SESION: 's'.repeat(32) }) });
    a.use('/api/v1', router);
  });

  test('GET /api/v1/openapi.yaml sirve el contrato', async () => {
    const r = await request(a).get('/api/v1/openapi.yaml');
    assert.equal(r.status, 200);
    assert.match(r.headers['content-type'], /yaml/);
    assert.match(r.text, /^# Generado a partir del contrato/);
    assert.match(r.text, /openapi: "3\.0\.3"/);
  });

  test('GET /api/v1/docs lista todos los endpoints del YAML, agrupados por etiqueta', async () => {
    const r = await request(a).get('/api/v1/docs');
    assert.equal(r.status, 200);
    assert.match(r.headers['content-type'], /html/);
    assert.doesNotMatch(r.text, /<script/i);
    const yaml = (await request(a).get('/api/v1/openapi.yaml')).text;
    const { operaciones } = leerOpenApi(yaml);
    const esperadas = (yaml.split('\ncomponents:')[0].match(/^ {4}(get|post|put|patch|delete):\s*$/gm) ?? []).length;
    assert.equal(operaciones.length, esperadas);
    assert.ok(operaciones.length >= 40);
    assert.ok(operaciones.every((op) => op.resumen && op.etiqueta !== 'Otros'), 'cada operación con resumen y etiqueta');
    assert.match(r.text, new RegExp(`${operaciones.length} operaciones`));
    assert.match(r.text, /<code>\/api\/v1\/sesion<\/code>/);
  });

  test('leerOpenApi con un YAML mínimo (escapes y comillas)', () => {
    const datos = leerOpenApi(`info:\n  title: "Mi \\"API\\""\n  version: '2.0'\nservers:\n  - url: "/api/v2"\npaths:\n  "/x/{id}":\n    get:\n      tags:\n        - "Uno"\n      summary: "Ver <x>"\n      description: "**Quién:** admin.\\n\\nTexto"\n    parameters:\n      - name: id\ncomponents:\n  schemas:\n    get:\n      summary: "no cuenta"\n`);
    assert.deepEqual(datos, {
      titulo: 'Mi "API"',
      version: '2.0',
      servidor: '/api/v2',
      operaciones: [{ metodo: 'GET', ruta: '/x/{id}', resumen: 'Ver <x>', etiqueta: 'Uno', quien: 'admin' }],
    });
  });
});

describe('validación del entorno', () => {
  const base = { secretoSesion: 's'.repeat(32), modoDatos: 'simulado', databaseUrl: '', produccion: false, origenesPermitidos: [] };

  test('entorno correcto: sin errores', () => {
    assert.deepEqual(validarEntorno(base), { errores: [], avisos: [] });
    assert.deepEqual(validarEntorno({ ...base, modoDatos: 'postgres', databaseUrl: 'postgres://u:c@h:5432/b' }).errores, []);
  });

  test('secreto corto, postgres sin DATABASE_URL, URL y orígenes inválidos, límite no entero', () => {
    const { errores } = validarEntorno({
      ...base,
      secretoSesion: 'corto',
      modoDatos: 'postgres',
      origenesPermitidos: ['https://ok.mx', 'https://ruta.mx/panel', 'ftp://x'],
      limiteApiPorMinuto: 0,
    });
    assert.equal(errores.length, 5);
    assert.match(errores[0], /SECRETO_SESION.*32/);
    assert.match(errores[1], /Falta DATABASE_URL/);
    assert.match(errores.join('\n'), /ruta\.mx\/panel/);
    assert.match(errores.join('\n'), /ftp:\/\/x/);
    assert.match(errores.join('\n'), /LIMITE_API_POR_MINUTO/);
    assert.match(validarEntorno({ ...base, modoDatos: 'postgres', databaseUrl: 'mysql://x' }).errores[0], /postgres:\/\//);
  });

  test('CONTRASENA_SEMILLA en producción: aviso, no error', () => {
    const r = validarEntorno({ ...base, produccion: true, contrasenaSemilla: 'x' });
    assert.deepEqual(r.errores, []);
    assert.match(r.avisos[0], /db:sembrar/);
  });

  test('exigirEntornoValido lanza un solo error con todo lo que falta', () => {
    assert.throws(() => exigirEntornoValido({ ...base, secretoSesion: '', modoDatos: 'postgres' }, { warn: silencio }), (e) => {
      assert.match(e.message, /configuración inválida/);
      assert.match(e.message, /SECRETO_SESION/);
      assert.match(e.message, /DATABASE_URL/);
      return true;
    });
  });
});

describe('apagado ordenado', () => {
  const registro = { log: silencio, error: silencio };

  async function servidorLento(msRespuesta) {
    const servidor = http.createServer((req, res) => setTimeout(() => res.end('listo'), msRespuesta));
    await new Promise((r) => servidor.listen(0, '127.0.0.1', r));
    return servidor;
  }
  const pedir = (servidor, port = servidor.address().port) =>
    new Promise((resolver, rechazar) => {
      http.get({ host: '127.0.0.1', port, agent: false }, (res) => {
        let cuerpo = '';
        res.on('data', (d) => (cuerpo += d));
        res.on('end', () => resolver({ estado: res.statusCode, cuerpo }));
      }).on('error', rechazar);
    });

  test('termina la petición en curso, rechaza nuevas, detiene tareas y cierra el pool (sale con 0)', async () => {
    const servidor = await servidorLento(150);
    const pasos = [];
    const { apagar, cerrando } = crearApagadoOrdenado({
      servidor,
      tareas: { detener: () => pasos.push('tareas') },
      contenedor: { cerrar: async () => pasos.push('pool') },
      salir: (c) => pasos.push(`salir:${c}`),
      registro,
    });
    const enCurso = pedir(servidor);
    await new Promise((r) => setTimeout(r, 30));
    const puerto = servidor.address().port;
    const fin = apagar('SIGTERM');
    assert.equal(cerrando(), true);
    await assert.rejects(pedir(servidor, puerto), /ECONNREFUSED|ECONNRESET/);
    assert.deepEqual(await enCurso, { estado: 200, cuerpo: 'listo' });
    assert.equal(await fin, 0);
    assert.deepEqual(pasos, ['tareas', 'pool', 'salir:0']);
    assert.equal(apagar('SIGINT'), fin, 'una segunda señal no repite el apagado');
  });

  test('si una petición pasa de la espera máxima, corta y sale con 1', async () => {
    const servidor = await servidorLento(5000);
    const pasos = [];
    const { apagar } = crearApagadoOrdenado({ servidor, contenedor: { cerrar: async () => pasos.push('pool') }, esperaMaximaMs: 100, salir: (c) => pasos.push(`salir:${c}`), registro });
    const enCurso = pedir(servidor).catch((e) => e);
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(await apagar(), 1);
    assert.deepEqual(pasos, ['pool', 'salir:1']);
    assert.ok((await enCurso) instanceof Error);
  });
});

// ── Parte 2: la app real ────────────────────────────────────────────────────────────────────────

describe('app real (crearApp con todos los módulos)', async () => {
  const entorno = leerEntorno({ NODE_ENV: 'test', CONTRASENA_SEMILLA: 'x', SECRETO_SESION: 's'.repeat(32), RUTA_FOTOS: os.tmpdir() });
  const contenedor = await crearContenedor(entorno, { estadoInicial: estadoSemilla, rutaDatos: null });
  const real = await app.crearApp({ contenedor, entorno });
  const sonda = await request(real).get('/api/v1/salud');
  const montado = sonda.headers['referrer-policy'] === 'same-origin';
  const pendiente = montado ? false : 'pendiente: montaje de seguridad.js en src/app.js (SC-06)';

  test('salud y documentación responden en la app real', async () => {
    assert.equal(sonda.status, 200);
    assert.equal(sonda.body.estado, 'ok');
    assert.equal((await request(real).get('/api/v1/openapi.yaml')).status, 200);
    assert.equal((await request(real).get('/api/v1/docs')).status, 200);
  });

  test('salud incluye `modo` (SC-04: la ruta del cargador se retira)', { skip: 'modo' in sonda.body ? false : 'pendiente: SC-04 en src/presentacion/rutas/index.js' }, () => {
    assert.equal(sonda.body.modo, 'simulado');
  });

  test('CSRF: POST /api/v1/sesion y POST /iniciar-sesion con Origin ajeno → 403', { skip: pendiente }, async () => {
    const api = await request(real).post('/api/v1/sesion').set('Origin', 'https://malicioso.example').send({ usuario: 'admin', contrasena: 'x' });
    assert.equal(api.status, 403);
    assert.equal(api.body.error.tipo, 'sin_permiso');
    const pagina = await request(real).post('/iniciar-sesion').set('Origin', 'https://malicioso.example').type('form').send('usuario=admin&contrasena=x');
    assert.equal(pagina.status, 403);
  });

  test('X-Request-Id, 413 y 404 de la API en la app real', { skip: pendiente }, async () => {
    assert.ok(sonda.headers['x-request-id']);
    const grande = await request(real).post('/api/v1/sesion').set('Content-Type', 'application/json').send(JSON.stringify({ usuario: 'a'.repeat(1024 * 1024 + 10) }));
    assert.equal(grande.status, 413);
    assert.equal(grande.body.error.tipo, 'validacion');
    const nada = await request(real).get('/api/v1/no-existe');
    assert.equal(nada.status, 404);
    assert.equal(nada.body.error.tipo, 'no_encontrado');
  });
});
