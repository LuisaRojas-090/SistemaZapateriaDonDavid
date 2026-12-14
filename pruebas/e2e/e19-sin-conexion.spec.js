// Escenario 19 (§15, §12): sin conexión, el vendedor registra una venta (folio provisional); al volver la red se
// sincroniza una sola vez aunque se reenvíe; una venta sin existencia al sincronizar queda "Con conflicto".
import { test, expect, servidorPorArchivo, entrar, otraSesion, existencia, uuid, SUC } from './soporte/comun.js';

const srv = servidorPorArchivo();

async function esperarCopiaDelServiceWorker(page, ruta) {
  await page.evaluate(() => navigator.serviceWorker.ready);
  if (!(await page.evaluate(() => Boolean(navigator.serviceWorker.controller)))) await page.reload();
  await expect
    .poll(
      () =>
        page.evaluate(async (r) => {
          for (const nombre of await caches.keys()) {
            const c = await caches.open(nombre);
            if (await c.match(r, { ignoreSearch: true })) return true;
          }
          return false;
        }, ruta),
      { timeout: 15000 },
    )
    .toBe(true);
}

async function vender(page, sku, talla, pares = 1) {
  const t = page.locator(`[data-dd-pdv-producto="${sku}"]`);
  await t.locator('select[name="talla"]').selectOption(String(talla));
  for (let i = 0; i < pares; i++) await t.locator('[data-dd-pdv-boton-agregar]').click();
  await page.locator('[data-dd-pdv-cobrar]').click();
}

test('E19 · venta sin red (V-PEND-1) → sincroniza una sola vez → otra sin existencia queda "Con conflicto"', async ({ page, context, browser }, info) => {
  await entrar(page, srv, 'vendedor');
  await page.goto('/panel/punto-de-venta');
  await esperarCopiaDelServiceWorker(page, '/panel/punto-de-venta');
  const antes1110 = await existencia(page, 'DD-1110', 26, SUC['El Inge']);

  await test.step('sin red: la página carga desde el SW e indica "Sin conexión"', async () => {
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Punto de venta', level: 1 })).toBeVisible();
    await expect(page.locator('[data-dd-sinc-boton]')).toBeVisible();
    await expect(page.locator('[data-dd-sinc-boton]')).toHaveAttribute('aria-label', /Sin conexión/);
  });

  await test.step('vende DD-1110 T26 sin red → aviso literal y folio provisional V-PEND-1', async () => {
    await vender(page, 'DD-1110', 26);
    const aviso = page.locator('[data-dd-pdv-mensaje]');
    await expect(aviso).toContainText('Sin conexión: la venta se guardó en este equipo y se enviará al recuperar la red.');
    await expect(aviso).toContainText('V-PEND-1');
    await expect(page.locator('[data-dd-sinc-cifra]')).toHaveText('1');
  });

  await test.step('otra caja agota DD-1067 T25 en El Inge; este equipo vende 1 sin red (V-PEND-2)', async () => {
    const admin = await otraSesion(browser, srv, info, 'admin');
    const r = await admin.page.request.post('/api/v1/ventas', {
      data: { sucursalId: SUC['El Inge'], formaPago: 'Efectivo', partidas: [{ sku: 'DD-1067', talla: 25, pares: 3 }], idOperacion: uuid() },
    });
    expect(r.status()).toBe(201);
    await admin.ctx.close();
    await vender(page, 'DD-1067', 25);
    await expect(page.locator('[data-dd-sinc-cifra]')).toHaveText('2');
  });

  await test.step('vuelve la red: 1 operación sincronizada; la otra "Con conflicto" con M-VE-02', async () => {
    await context.setOffline(false);
    await expect(page.locator('.dd-toast').filter({ hasText: /1 operación sincronizada/ }).first()).toBeVisible({ timeout: 20000 });
    await page.locator('[data-dd-sinc-boton]').click();
    const modal = page.locator('#dd-modal-sincronizacion');
    await expect(modal).toBeVisible();
    await expect(modal.locator('[data-dd-sinc-operacion]')).toHaveCount(1);
    await expect(modal).toContainText('Con conflicto');
    await expect(modal).toContainText('Ya no hay existencia suficiente de Bota Industrial Piel Nubuck talla 25.');
    expect(await existencia(page, 'DD-1110', 26, SUC['El Inge'])).toBe(antes1110 - 1);
    expect(await existencia(page, 'DD-1067', 25, SUC['El Inge'])).toBe(0);
  });

  await test.step('reenviar la operación aplicada no duplica la venta (idempotencia)', async () => {
    const admin = await otraSesion(browser, srv, info, 'admin');
    const { ventas } = await (await admin.page.request.get(`/api/v1/ventas?sucursal=${SUC['El Inge']}`)).json();
    const sincronizada = ventas.find((v) => v.partidas.some((p) => p.sku === 'DD-1110'));
    expect(sincronizada.folio).toMatch(/^V-\d{6}$/);
    const op = {
      idOperacion: sincronizada.idOperacion,
      tipo: 'venta',
      datos: { sucursalId: SUC['El Inge'], formaPago: 'Efectivo', partidas: [{ sku: 'DD-1110', talla: 26, pares: 1 }], idOperacion: sincronizada.idOperacion },
      creadaEn: new Date().toISOString(),
      usuario: 'vendedor',
      sucursalId: SUC['El Inge'],
    };
    const r1 = await page.request.post('/api/v1/sincronizacion', { data: { operaciones: [op] } });
    const r2 = await page.request.post('/api/v1/sincronizacion', { data: { operaciones: [op] } });
    expect(r1.status()).toBe(200);
    expect((await r1.json())[0]).toMatchObject({ resultado: 'aplicada', folio: sincronizada.folio });
    expect((await r2.json())[0]).toMatchObject({ resultado: 'aplicada', folio: sincronizada.folio });
    const despues = (await (await admin.page.request.get(`/api/v1/ventas?sucursal=${SUC['El Inge']}`)).json()).ventas;
    expect(despues).toHaveLength(ventas.length);
    expect(await existencia(page, 'DD-1110', 26, SUC['El Inge'])).toBe(antes1110 - 1);
    await admin.ctx.close();
  });

  await test.step('"Descartar" quita la operación con conflicto', async () => {
    const modal = page.locator('#dd-modal-sincronizacion');
    await modal.getByRole('button', { name: /Descartar/ }).first().click();
    const confirmar = page.locator('dialog[open]').filter({ hasNotText: 'Operaciones sin sincronizar' });
    if (await confirmar.count()) await confirmar.last().getByRole('button', { name: /Descartar/ }).click();
    await expect(page.locator('#dd-modal-sincronizacion [data-dd-sinc-operacion]')).toHaveCount(0);
  });
});

test('E19 · el sitio público no queda bajo el Service Worker', async ({ page }) => {
  await entrar(page, srv, 'vendedor');
  await page.goto('/panel/punto-de-venta');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.goto('/catalogo');
  expect(await page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(false);
  const alcances = await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).map((r) => new URL(r.scope).pathname));
  expect(alcances).toEqual(['/panel/']);
});
