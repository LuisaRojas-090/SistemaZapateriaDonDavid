// Pantallas por rol para los recorridos transversales (escenarios 22 y 23, suite visual y accesibilidad).
import { expect } from '@playwright/test';
import { entrar, crearCliente, otraSesion, uuid, SUC } from './comun.js';

export const RECORRIDO = Object.freeze({
  anonimo: [
    ['portada', '/'],
    ['catalogo', '/catalogo'],
    ['detalle', '/producto/DD-1110?suc=Her-Vaz&talla=30'],
    ['apartar-sin-sesion', '/apartar/DD-1110'],
    ['mis-apartados-sin-sesion', '/mis-apartados'],
    ['iniciar-sesion', '/iniciar-sesion'],
    ['crear-cuenta', '/crear-cuenta'],
    ['solo-personal', '/panel/informes'],
    ['404', '/no-existe-esta-pagina'],
  ],
  cliente: [
    ['catalogo', '/catalogo?suc=Her-Vaz'],
    ['detalle', '/producto/DD-1201?suc=Her-Vaz&talla=26'],
    ['apartar', '/apartar/DD-1201?suc=Her-Vaz&talla=26'],
    ['mis-apartados', '/mis-apartados'],
    ['cambiar-contrasena', '/cambiar-contrasena'],
  ],
  admin: [
    ['informes', '/panel/informes'],
    ['inventario', '/panel/inventario'],
    ['punto-de-venta', '/panel/punto-de-venta'],
    ['apartados', '/panel/apartados'],
    ['movimientos', '/panel/movimientos'],
    ['traspasos', '/panel/traspasos'],
    ['clientes', '/panel/clientes'],
    ['empleados', '/panel/empleados'],
    ['sucursales', '/panel/sucursales'],
  ],
  encargado: [
    ['informes', '/panel/informes'],
    ['inventario', '/panel/inventario'],
    ['punto-de-venta', '/panel/punto-de-venta'],
    ['apartados', '/panel/apartados'],
    ['movimientos', '/panel/movimientos'],
    ['traspasos', '/panel/traspasos'],
  ],
  vendedor: [
    ['punto-de-venta', '/panel/punto-de-venta'],
    ['apartados', '/panel/apartados'],
    ['movimientos', '/panel/movimientos'],
    ['traspasos', '/panel/traspasos'],
    ['acceso-denegado', '/panel/inventario'],
  ],
});

/** Deja datos para que las pantallas no estén vacías: cliente con apartados, ventas, traspaso y anticipo. */
export async function sembrarDatos(browser, srv, info) {
  const cli = await otraSesion(browser, srv, info);
  await crearCliente(cli.page, srv, 'cliente.qa', 'Lucía Hernández', '4181234500');
  for (const [sku, suc, talla] of [['DD-1201', 'Her-Vaz', 26], ['DD-1110', 'Don David', 27], ['DD-1045', 'El Inge', 26]]) {
    expect((await cli.page.request.post('/api/v1/apartados', { data: { sku, sucursalId: SUC[suc], talla, pares: 1 } })).status()).toBe(201);
  }
  await cli.ctx.close();
  const adm = await otraSesion(browser, srv, info, 'admin');
  const r = adm.page.request;
  await r.post('/api/v1/apartados/AP-000002/confirmacion', { data: { idOperacion: uuid() } });
  await r.post('/api/v1/apartados/AP-000002/anticipo', { data: { monto: 195, formaPago: 'Transferencia', idOperacion: uuid() } });
  await r.post('/api/v1/ventas', { data: { sucursalId: SUC['Don David'], formaPago: 'Efectivo', partidas: [{ sku: 'DD-1045', talla: 25, pares: 2 }, { sku: 'DD-1201', talla: 24, pares: 1 }], idOperacion: uuid() } });
  await r.post('/api/v1/ventas', { data: { sucursalId: SUC['El Inge'], formaPago: 'Tarjeta de crédito', partidas: [{ sku: 'DD-1140', talla: 26, pares: 1 }], idOperacion: uuid() } });
  await r.post('/api/v1/traspasos', { data: { origen: SUC['Don David'], destino: SUC['Her-Vaz'], sku: 'DD-1110', talla: 28, pares: 2, nota: 'lo lleva Pedro en la tarde' } });
  await adm.ctx.close();
  // Las cuentas semilla ya cambiaron su temporal (otraSesion → entrar)
  for (const u of ['encargado', 'vendedor']) {
    const s = await otraSesion(browser, srv, info, u);
    await s.ctx.close();
  }
}

/** Prepara la sesión de un rol en `page` (anónimo: sin sesión). */
export async function sesionDeRol(page, srv, rol) {
  await page.context().clearCookies();
  if (rol === 'anonimo') return;
  await entrar(page, srv, rol === 'cliente' ? 'cliente.qa' : rol);
}

/** Espera a que la página termine (red en reposo y fuentes). */
export async function esperarPagina(page) {
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.evaluate(() => document.fonts?.ready).catch(() => {});
}
