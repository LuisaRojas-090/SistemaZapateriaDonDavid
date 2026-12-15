// Matriz endpoint × rol en modo PostgreSQL (backend/10, "Qué revisa" 2).
// Cada endpoint de la §11 (api.md §4) se llama con los 5 roles: público (sin sesión), cliente, vendedor, encargado y
// admin. Se verifica el código esperado (200/201/204, 401, 403) y, en los errores, el formato de la §11.
// Las peticiones que cambian datos se hacen sobre una base recién reiniciada para cada rol, con sus propios datos
// de partida (un apartado de su sucursal, un traspaso hacia o desde su sucursal, etc.).
// La matriz resultante se guarda en pruebas/api-postgres/.resultados/matriz.md.
import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { HAY_BASE, ROLES, SUC, apartar, cerrarTodo, crearAppPg, esError, guardarResultado, randomUUID, reiniciar, sesion, venta } from './_apoyo.js';

// PNG de 1 × 1 válido (las fotos se validan por contenido).
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

// Sucursal de trabajo de cada rol del personal en la semilla.
const SUC_ROL = { vendedor: SUC.EL_INGE, encargado: SUC.DON_DAVID, admin: SUC.HER_VAZ, cliente: SUC.EL_INGE, publico: SUC.EL_INGE };
// Una talla con existencia de DD-1110 en cada sucursal (semilla): Don David 27 (5), El Inge 27 (6), Her-Vaz 28 (8).
const TALLA_1110 = { [SUC.DON_DAVID]: 27, [SUC.EL_INGE]: 27, [SUC.HER_VAZ]: 28 };

const OK = (codigo, roles) => Object.fromEntries(ROLES.map((r) => [r, roles.includes(r) ? codigo : r === 'publico' ? 401 : 403]));
const TODOS = (codigo) => Object.fromEntries(ROLES.map((r) => [r, codigo]));
const PERSONAL = ['vendedor', 'encargado', 'admin'];
const GESTION = ['encargado', 'admin'];
const SESION = ['cliente', ...PERSONAL];

/** Apartado de cliente1 en la sucursal del rol; `hasta` = 'Confirmada' | 'Apartado'. */
async function apartadoDe(ctx, rol, hasta = null) {
  const suc = SUC_ROL[rol];
  const ap = await apartar(await ctx.agente('cliente'), { sucursalId: suc, talla: TALLA_1110[suc] });
  const admin = await ctx.agente('admin');
  if (hasta) assert.equal((await admin.post(`/api/v1/apartados/${ap.folio}/confirmacion`).send({})).status, 200);
  if (hasta === 'Apartado') {
    const r = await admin.post(`/api/v1/apartados/${ap.folio}/anticipo`).send({ monto: ap.anticipoSugerido, formaPago: 'Efectivo', idOperacion: randomUUID() });
    assert.equal(r.status, 200, JSON.stringify(r.body));
  }
  return { folio: ap.folio };
}

/** Traspaso en tránsito enviado por el admin. */
async function traspaso(ctx, origen, destino) {
  const admin = await ctx.agente('admin');
  const r = await admin.post('/api/v1/traspasos').send({ origen, destino, sku: 'DD-1110', talla: TALLA_1110[origen], pares: 1 });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return { folio: r.body.traspaso.folio };
}

const otra = (suc) => (suc === SUC.HER_VAZ ? SUC.DON_DAVID : SUC.HER_VAZ);

const productoF5 = (suc, sku = 'QA-0001') => ({
  sku,
  nombre: 'Modelo de prueba QA',
  marca: 'Yukon',
  categoria: 'Casual',
  genero: 'Unisex',
  material: '',
  precio: 999,
  descripcion: '',
  sucursales: [suc],
  filas: [{ talla: 26, pares: { [suc]: 2 } }],
});

/**
 * [clave, método, ruta(datos, rol), cuerpo(datos, rol) | null, esperado por rol, { muta, preparar(ctx, rol), sucursalRol, foto }]
 * sucursalRol: el encargado y el vendedor trabajan en su sucursal asignada (la de SUC_ROL); el admin en "Todas".
 */
const ENDPOINTS = [
  // 4.1 Sesión y cuentas
  ['POST /sesion', 'post', () => '/api/v1/sesion', () => ({ usuario: 'vendedor', contrasena: 'semilla' }), TODOS(200), { muta: true }],
  ['DELETE /sesion', 'delete', () => '/api/v1/sesion', null, OK(204, SESION), { muta: true }],
  ['GET /sesion', 'get', () => '/api/v1/sesion', null, OK(200, SESION)],
  ['PUT /sesion/contrasena', 'put', () => '/api/v1/sesion/contrasena', () => ({ actual: 'semilla', nueva: 'nueva123', confirmacion: 'nueva123' }), OK(200, SESION), { muta: true }],
  ['PUT /sesion/sucursal-trabajo', 'put', () => '/api/v1/sesion/sucursal-trabajo', () => ({ sucursalId: SUC.HER_VAZ }), OK(200, ['vendedor', 'encargado']), { muta: true }],
  ['POST /clientes', 'post', () => '/api/v1/clientes', (_d, rol) => ({ nombre: 'Cliente Nuevo', usuario: `nuevo.${rol}`, telefono: '4181112233', contrasena: 'secreta1' }), TODOS(201), { muta: true }],
  // 4.2 Catálogo
  ['GET /catalogo/productos', 'get', () => '/api/v1/catalogo/productos', null, TODOS(200)],
  ['GET /catalogo/productos/:sku', 'get', () => '/api/v1/catalogo/productos/DD-1110', null, TODOS(200)],
  ['GET /catalogo/filtros', 'get', () => '/api/v1/catalogo/filtros', null, TODOS(200)],
  // 4.3 Inventario y fotos
  ['GET /productos', 'get', () => '/api/v1/productos', null, OK(200, GESTION)],
  ['POST /productos', 'post', () => '/api/v1/productos', (_d, rol) => productoF5(rol === 'admin' ? SUC.HER_VAZ : SUC.DON_DAVID), OK(201, GESTION), { muta: true }],
  ['PUT /productos/:sku', 'put', () => '/api/v1/productos/DD-1045', (_d, rol) => { const s = rol === 'admin' ? SUC.HER_VAZ : SUC.DON_DAVID; const { sku, ...resto } = productoF5(s); return { ...resto, nombre: 'Mocasín Piel Clásico' }; }, OK(200, GESTION), { muta: true }],
  ['DELETE /productos/:sku/existencias', 'delete', () => '/api/v1/productos/DD-1045/existencias', null, OK(200, GESTION), { muta: true }],
  ['PUT /productos/:sku/fotos/:ranura', 'put', () => '/api/v1/productos/DD-1045/fotos/1', null, OK(200, ['admin']), { muta: true, foto: true }],
  ['DELETE /productos/:sku/fotos/:ranura', 'delete', () => '/api/v1/productos/DD-1045/fotos/1', null, OK(200, ['admin']), { muta: true }],
  // 4.4 Administración
  ['GET /sucursales', 'get', () => '/api/v1/sucursales', null, OK(200, PERSONAL)],
  ['POST /sucursales', 'post', () => '/api/v1/sucursales', () => ({ nombre: 'Sucursal QA', whatsapp: '4181234567' }), OK(201, ['admin']), { muta: true }],
  ['PATCH /sucursales/:id', 'patch', () => `/api/v1/sucursales/${SUC.EL_INGE}`, () => ({ whatsapp: '4189998877' }), OK(200, ['admin']), { muta: true }],
  ['GET /empleados', 'get', () => '/api/v1/empleados', null, OK(200, ['admin'])],
  ['GET /empleados?sucursal=:id', 'get', () => `/api/v1/empleados?sucursal=${SUC.EL_INGE}`, null, OK(200, PERSONAL)],
  ['POST /empleados', 'post', () => '/api/v1/empleados', () => ({ nombre: 'Empleado Nuevo', usuario: 'emp.qa', rol: 'vendedor', sucursal: SUC.HER_VAZ }), OK(201, ['admin']), { muta: true }],
  ['PATCH /empleados/:usuario', 'patch', () => '/api/v1/empleados/vendedor', () => ({ sucursalId: SUC.HER_VAZ }), OK(200, ['admin']), { muta: true }],
  ['DELETE /empleados/:usuario', 'delete', () => '/api/v1/empleados/vendedor', null, OK(204, ['admin']), { muta: true }],
  ['POST /usuarios/:usuario/contrasena-temporal', 'post', () => '/api/v1/usuarios/vendedor/contrasena-temporal', null, OK(200, ['admin']), { muta: true }],
  ['GET /clientes', 'get', () => '/api/v1/clientes', null, OK(200, ['admin'])],
  ['POST /clientes/:usuario/desbloqueo', 'post', () => '/api/v1/clientes/cliente1/desbloqueo', null, OK(200, ['admin']), { muta: true }],
  // 4.5 Punto de venta
  ['GET /punto-de-venta/productos', 'get', () => '/api/v1/punto-de-venta/productos', null, OK(200, PERSONAL)],
  ['POST /ventas', 'post', () => '/api/v1/ventas', (_d, rol) => venta({ sucursalId: SUC_ROL[rol] === SUC.HER_VAZ ? SUC.HER_VAZ : SUC_ROL[rol], partidas: [{ sku: 'DD-1110', talla: TALLA_1110[SUC_ROL[rol]], pares: 1 }] }), OK(201, PERSONAL), { muta: true }],
  ['GET /ventas', 'get', () => '/api/v1/ventas', null, OK(200, GESTION)],
  // 4.6 Apartados
  ['POST /apartados', 'post', () => '/api/v1/apartados', () => ({ sku: 'DD-1110', sucursalId: SUC.HER_VAZ, talla: 30, pares: 1 }), OK(201, ['cliente']), { muta: true }],
  ['GET /mis-apartados', 'get', () => '/api/v1/mis-apartados', null, OK(200, ['cliente'])],
  ['POST /apartados/:folio/whatsapp', 'post', (d) => `/api/v1/apartados/${d.folio}/whatsapp`, () => ({}), OK(200, ['cliente']), { muta: true, preparar: (ctx, rol) => apartadoDe(ctx, rol) }],
  ['GET /apartados', 'get', () => '/api/v1/apartados', null, OK(200, PERSONAL)],
  ['POST /apartados/:folio/confirmacion', 'post', (d) => `/api/v1/apartados/${d.folio}/confirmacion`, () => ({}), OK(200, PERSONAL), { muta: true, preparar: (ctx, rol) => apartadoDe(ctx, rol) }],
  ['POST /apartados/:folio/anticipo', 'post', (d) => `/api/v1/apartados/${d.folio}/anticipo`, () => ({ monto: 200, formaPago: 'Efectivo', idOperacion: randomUUID() }), OK(200, PERSONAL), { muta: true, preparar: (ctx, rol) => apartadoDe(ctx, rol, 'Confirmada') }],
  ['POST /apartados/:folio/entrega', 'post', (d) => `/api/v1/apartados/${d.folio}/entrega`, () => ({ formaPago: 'Efectivo', idOperacion: randomUUID() }), OK(200, PERSONAL), { muta: true, preparar: (ctx, rol) => apartadoDe(ctx, rol, 'Apartado') }],
  ['POST /apartados/:folio/extension', 'post', (d) => `/api/v1/apartados/${d.folio}/extension`, () => ({}), OK(200, GESTION), { muta: true, preparar: (ctx, rol) => apartadoDe(ctx, rol, 'Confirmada') }],
  ['POST /apartados/:folio/cancelacion', 'post', (d) => `/api/v1/apartados/${d.folio}/cancelacion`, () => ({}), OK(200, GESTION), { muta: true, preparar: (ctx, rol) => apartadoDe(ctx, rol, 'Apartado') }],
  ['POST /apartados/:folio/vencimiento-simulado', 'post', (d) => `/api/v1/apartados/${d.folio}/vencimiento-simulado`, () => ({}), OK(200, GESTION), { muta: true, preparar: (ctx, rol) => apartadoDe(ctx, rol, 'Confirmada') }],
  // 4.7 Traspasos y movimientos
  ['GET /traspasos', 'get', () => '/api/v1/traspasos', null, OK(200, PERSONAL)],
  ['POST /traspasos', 'post', () => '/api/v1/traspasos', (_d, rol) => { const o = rol === 'admin' ? SUC.DON_DAVID : SUC_ROL[rol]; return { origen: o, destino: otra(o), sku: 'DD-1110', talla: TALLA_1110[o], pares: 1 }; }, OK(201, PERSONAL), { muta: true }],
  ['POST /traspasos/:folio/recepcion', 'post', (d) => `/api/v1/traspasos/${d.folio}/recepcion`, () => ({}), OK(200, PERSONAL), { muta: true, preparar: (ctx, rol) => traspaso(ctx, otra(SUC_ROL[rol]), SUC_ROL[rol]) }],
  ['POST /traspasos/:folio/cancelacion', 'post', (d) => `/api/v1/traspasos/${d.folio}/cancelacion`, () => ({}), OK(200, PERSONAL), { muta: true, preparar: (ctx, rol) => traspaso(ctx, SUC_ROL[rol], otra(SUC_ROL[rol])) }],
  ['GET /movimientos', 'get', () => '/api/v1/movimientos', null, OK(200, PERSONAL)],
  // 4.8 Informes
  ['GET /informes/resumen', 'get', () => '/api/v1/informes/resumen', null, OK(200, GESTION)],
  ['GET /informes/reporte', 'get', () => '/api/v1/informes/reporte?periodo=30', null, OK(200, GESTION)],
  ['GET /informes/reporte.csv', 'get', () => '/api/v1/informes/reporte.csv?periodo=30', null, OK(200, GESTION)],
  // 4.9 Sincronización y salud (+ documentación de 09)
  ['POST /sincronizacion', 'post', () => '/api/v1/sincronizacion', (_d, rol) => ({ operaciones: [{ idOperacion: randomUUID(), tipo: 'venta', datos: { sucursalId: SUC_ROL[rol], formaPago: 'Efectivo', partidas: [{ sku: 'DD-1110', talla: TALLA_1110[SUC_ROL[rol]], pares: 1 }] }, creadaEn: new Date().toISOString(), usuario: rol === 'publico' ? 'x' : rol === 'cliente' ? 'cliente1' : rol, sucursalId: SUC_ROL[rol] }] }), OK(200, PERSONAL), { muta: true }],
  ['GET /salud', 'get', () => '/api/v1/salud', null, TODOS(200)],
  ['GET /openapi.yaml', 'get', () => '/api/v1/openapi.yaml', null, TODOS(200)],
  ['GET /docs', 'get', () => '/api/v1/docs', null, TODOS(200)],
];

const TIPO = { 401: 'no_autenticado', 403: 'sin_permiso' };

if (!HAY_BASE) {
  test.skip('Matriz endpoint × rol · postgres (falta DATABASE_URL_PRUEBAS)');
} else {
  const matriz = {};
  let app;

  after(async () => {
    const filas = ENDPOINTS.map(([clave]) => `| \`${clave}\` | ${ROLES.map((r) => matriz[clave]?.[r] ?? '—').join(' | ')} |`);
    guardarResultado(
      'matriz.md',
      `| Endpoint | ${ROLES.join(' | ')} |\n|---|${ROLES.map(() => ':-:').join('|')}|\n${filas.join('\n')}\n`,
    );
    await cerrarTodo();
  });

  describe('Matriz endpoint × rol · postgres', { concurrency: 1 }, () => {
    test('app real en modo PostgreSQL', async () => {
      ({ app } = await crearAppPg());
    });

    for (const [clave, metodo, ruta, cuerpo, esperado, opciones = {}] of ENDPOINTS) {
      test(clave, async () => {
        const fallas = [];
        matriz[clave] = {};
        if (!opciones.muta) await reiniciar();
        for (const rol of ROLES) {
          if (opciones.muta) await reiniciar();
          const agentes = {};
          const ctx = { app, agente: async (r) => (agentes[r] ??= await sesion(app, r)) };
          const datos = opciones.preparar ? await opciones.preparar(ctx, rol) : {};
          const agente = await ctx.agente(rol);
          let peticion = agente[metodo](ruta(datos, rol));
          if (opciones.foto) peticion = peticion.attach('foto', PNG, { filename: 'foto.png', contentType: 'image/png' });
          else if (cuerpo) peticion = peticion.send(cuerpo(datos, rol));
          const r = await peticion;
          const esperadoRol = esperado[rol];
          try {
            if (esperadoRol >= 400) esError(r, esperadoRol, TIPO[esperadoRol]);
            else assert.equal(r.status, esperadoRol, `${r.status} ${JSON.stringify(r.body).slice(0, 300)}`);
            matriz[clave][rol] = `✔ ${r.status}`;
          } catch (error) {
            matriz[clave][rol] = `✖ ${r.status} (esperado ${esperadoRol})`;
            fallas.push(`${rol}: ${error.message.split('\n')[0]}`);
          }
        }
        assert.deepEqual(fallas, [], fallas.join('\n'));
      });
    }
  });
}
