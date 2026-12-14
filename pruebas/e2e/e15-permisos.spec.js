// Escenario 15 (§15): el vendedor abre /panel/inventario → Acceso denegado (403); POST /api/v1/productos como vendedor → 403.
// Además la matriz completa de §4.1 (cada rol × cada pantalla, página y API) y acciones de §4.2 con peticiones manipuladas.
import { test, expect, servidorPorArchivo, entrar, crearCliente, otraSesion, PANTALLAS, PERMISOS_PANTALLA, uuid, SUC } from './soporte/comun.js';

const srv = servidorPorArchivo();
const NOMBRE = { informes: 'Informes', inventario: 'Inventario', 'punto-de-venta': 'Punto de venta', apartados: 'Apartados', movimientos: 'Movimientos', traspasos: 'Traspasos', clientes: 'Clientes', empleados: 'Empleados', sucursales: 'Sucursales' };
const API_LECTURA = { informes: '/api/v1/informes/resumen', inventario: '/api/v1/productos', 'punto-de-venta': '/api/v1/punto-de-venta/productos', apartados: '/api/v1/apartados', movimientos: '/api/v1/movimientos', traspasos: '/api/v1/traspasos', clientes: '/api/v1/clientes', empleados: '/api/v1/empleados', sucursales: null };

test('E15 · vendedor: /panel/inventario → 403 "Acceso denegado"; POST /api/v1/productos → 403', async ({ page }) => {
  await entrar(page, srv, 'vendedor');
  const r = await page.goto('/panel/inventario');
  expect(r.status()).toBe(403);
  await expect(page.getByRole('heading', { name: 'Acceso denegado', level: 1 })).toBeVisible();
  await expect(page.getByText('Tu rol (Vendedor) no tiene permiso para ver Inventario.')).toBeVisible();
  await page.getByRole('link', { name: 'Ir a mi pantalla' }).click();
  await expect(page).toHaveURL(/\/panel\/punto-de-venta$/);
  const api = await page.request.post('/api/v1/productos', {
    data: { sku: 'QA-9', nombre: 'No permitido', marca: 'X', categoria: 'Casual', genero: 'Unisex', precio: 1, sucursales: [2], filas: [{ talla: 25, pares: { 2: 1 } }] },
  });
  expect(api.status()).toBe(403);
  expect((await api.json()).error).toMatchObject({ tipo: 'sin_permiso', mensaje: 'No tienes permiso para realizar esta acción.' });
});

for (const rol of ['admin', 'encargado', 'vendedor']) {
  test(`E15 · matriz §4.1 · ${rol}: cada pantalla del panel (página, menú y API)`, async ({ page }) => {
    await entrar(page, srv, rol);
    for (const [clave, ruta] of Object.entries(PANTALLAS)) {
      const permitido = PERMISOS_PANTALLA[rol].includes(clave);
      const r = await page.goto(ruta);
      expect(r.status(), `${rol} ${ruta}`).toBe(permitido ? 200 : 403);
      if (!permitido) await expect(page.getByText(`Tu rol (${rol === 'encargado' ? 'Encargado' : 'Vendedor'}) no tiene permiso para ver ${NOMBRE[clave]}.`)).toBeVisible();
      if (API_LECTURA[clave]) {
        const a = await page.request.get(API_LECTURA[clave]);
        expect(a.status(), `${rol} GET ${API_LECTURA[clave]}`).toBe(permitido ? 200 : 403);
      }
    }
    // El menú tiene exactamente las pantallas del rol, en el orden de §4.1
    await page.goto(PANTALLAS[PERMISOS_PANTALLA[rol][0]]);
    const menu = page.getByRole('button', { name: 'Menú' });
    if (await menu.isVisible()) await menu.click();
    const enlaces = page.locator('nav[aria-label="Pantallas del panel"]:visible').first().getByRole('link');
    // En el menú de celular cada enlace lleva su ícono (ligadura de Material Symbols) antes del nombre
    await expect(enlaces).toHaveText(PERMISOS_PANTALLA[rol].map((c) => new RegExp(`(^|\\s)${NOMBRE[c]}$`)));
  });
}

test('E15 · sin sesión y cliente en /panel → "Solo personal" (401); API 401/403', async ({ page, context }) => {
  let r = await page.goto('/panel/apartados');
  expect(r.status()).toBe(401);
  await expect(page.getByText('Esta zona es solo para el personal. Inicia sesión con una cuenta autorizada.')).toBeVisible();
  expect((await page.request.get('/api/v1/apartados')).status()).toBe(401);
  await crearCliente(page, srv, 'cli.e15');
  r = await page.goto('/panel/informes');
  expect(r.status()).toBe(401);
  expect((await page.request.get('/api/v1/apartados')).status()).toBe(403);
  await context.clearCookies();
});

test('E15 · §4.2 acciones con peticiones manipuladas', async ({ page, browser }, info) => {
  const cli = await otraSesion(browser, srv, info);
  await crearCliente(cli.page, srv, 'cli.e15b');
  await cli.page.request.post('/api/v1/apartados', { data: { sku: 'DD-1045', sucursalId: SUC['Don David'], talla: 25, pares: 1 } });
  // el cliente no puede confirmar su propio apartado
  expect((await cli.page.request.post('/api/v1/apartados/AP-000001/confirmacion', { data: {} })).status()).toBe(403);
  await cli.ctx.close();

  await entrar(page, srv, 'vendedor');
  const casos = [
    ['vendedor extiende plazo', () => page.request.post('/api/v1/apartados/AP-000001/extension', { data: {} })],
    ['vendedor cancela apartado', () => page.request.post('/api/v1/apartados/AP-000001/cancelacion', { data: {} })],
    ['vendedor simula vencimiento', () => page.request.post('/api/v1/apartados/AP-000001/vencimiento-simulado', { data: {} })],
    ['vendedor (El Inge) vende en Don David', () => page.request.post('/api/v1/ventas', { data: { sucursalId: SUC['Don David'], formaPago: 'Efectivo', partidas: [{ sku: 'DD-1045', talla: 25, pares: 1 }], idOperacion: uuid() } })],
    ['vendedor envía traspaso desde Don David', () => page.request.post('/api/v1/traspasos', { data: { origen: SUC['Don David'], destino: SUC['Her-Vaz'], sku: 'DD-1045', talla: 25, pares: 1 } })],
    ['vendedor crea sucursal', () => page.request.post('/api/v1/sucursales', { data: { nombre: 'Pirata' } })],
    ['vendedor crea empleado', () => page.request.post('/api/v1/empleados', { data: { nombre: 'Pirata Uno', usuario: 'pirata', rol: 'encargado', sucursal: 2 } })],
    ['vendedor desbloquea cliente', () => page.request.post('/api/v1/clientes/cli.e15b/desbloqueo')],
    ['vendedor pide temporal de otro', () => page.request.post('/api/v1/usuarios/admin/contrasena-temporal')],
    ['vendedor ve inventario de Don David en PDV', () => page.request.get(`/api/v1/punto-de-venta/productos?sucursal=${SUC['Don David']}`)],
  ];
  for (const [nombre, fn] of casos) {
    const r = await fn();
    expect([403, 404].includes(r.status()) ? r.status() : r.status(), nombre).toBe(403);
  }
  // Un vendedor en su sucursal no ve el apartado de Don David (no es visible) → 403/404, nunca 200
  const conf = await page.request.post('/api/v1/apartados/AP-000001/confirmacion', { data: {} });
  expect([403, 404]).toContain(conf.status());

  const admin = await otraSesion(browser, srv, info, 'admin');
  expect((await admin.page.request.put('/api/v1/sesion/sucursal-trabajo', { data: { sucursalId: 2 } })).status()).toBe(403);
  expect((await admin.page.request.delete('/api/v1/empleados/admin')).status()).toBe(409);
  await admin.ctx.close();
});
