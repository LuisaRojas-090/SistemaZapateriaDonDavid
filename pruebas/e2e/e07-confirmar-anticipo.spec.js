// Escenario 7 (§15): el vendedor de esa sucursal confirma, recibe anticipo menor al 10 % (rechazado), luego el
// sugerido: la existencia baja y hay movimiento `Salida`. (Her-Vaz no tiene personal: "Trabajando en", D-07.)
import { test, expect, servidorPorArchivo, crearCliente, otraSesion, entrar, cambiarTrabajandoEn, esperarToast, existencia, SUC } from './soporte/comun.js';

const srv = servidorPorArchivo();

test('E07 · confirmar → anticipo $129 rechazado (M-AP-03) → $195 aceptado → existencia baja y Salida', async ({ page, browser }, info) => {
  const cliente = await otraSesion(browser, srv, info);
  await crearCliente(cliente.page, srv, 'cli.e07');
  const r = await cliente.page.request.post('/api/v1/apartados', { data: { sku: 'DD-1110', sucursalId: SUC['Her-Vaz'], talla: 30, pares: 1 } });
  expect(r.status()).toBe(201);
  await cliente.ctx.close();

  await entrar(page, srv, 'vendedor');
  await page.goto('/panel/apartados');
  await test.step('el vendedor (El Inge) no ve el apartado de Her-Vaz hasta cambiar "Trabajando en"', async () => {
    await expect(page.locator('[data-dd-apartado="AP-000001"]')).toHaveCount(0);
    await cambiarTrabajandoEn(page, 'Her-Vaz');
  });
  const antes = await existencia(page, 'DD-1110', 30, SUC['Her-Vaz']);
  expect(antes).toBe(3);

  const tarjeta = page.locator('[data-dd-apartado="AP-000001"]');
  await test.step('Confirmar → "Apartado confirmado" y estado Confirmada', async () => {
    await expect(tarjeta).toContainText('AP-000001 · cliente cli.e07');
    await expect(tarjeta).toContainText('Bota Roper Piel Miel · talla 30 × 1');
    await expect(tarjeta).toContainText('Her-Vaz · Total $1,299 · Anticipo sugerido $195 · pagado $0');
    // El vendedor no puede extender ni cancelar (§4.2, §7.1)
    await expect(tarjeta.getByRole('button', { name: 'Extender plazo' })).toHaveCount(0);
    await expect(tarjeta.getByRole('button', { name: 'Cancelar' })).toHaveCount(0);
    await tarjeta.getByRole('button', { name: 'Confirmar' }).click();
    await esperarToast(page, 'Apartado confirmado');
    await expect(tarjeta).toContainText('Confirmada');
  });

  const modal = page.locator('#dd-modal-anticipo');
  await test.step('Anticipo $129 (un peso abajo del mínimo $130) → M-AP-03; el modal conserva el monto', async () => {
    await tarjeta.getByRole('button', { name: 'Anticipo recibido' }).click();
    await expect(modal).toBeVisible();
    await expect(modal.getByLabel('Anticipo recibido ($)')).toHaveValue(/^195(\.00?)?$/);
    await expect(modal).toContainText('Mínimo $130 (10 %), sugerido $195 (15 %)');
    await modal.getByLabel('Anticipo recibido ($)').fill('129');
    await modal.getByRole('button', { name: 'Registrar anticipo' }).click();
    await expect(modal.getByText('El anticipo mínimo es $130 (10% del total).').first()).toBeVisible();
    await expect(modal.getByLabel('Anticipo recibido ($)')).toHaveValue('129');
    expect(await existencia(page, 'DD-1110', 30, SUC['Her-Vaz'])).toBe(antes);
  });

  await test.step('Anticipo sugerido $195 → "Anticipo registrado", estado Apartado', async () => {
    await modal.getByLabel('Anticipo recibido ($)').fill('195');
    await modal.getByRole('button', { name: 'Registrar anticipo' }).click();
    await esperarToast(page, 'Anticipo registrado');
    await expect(modal).toBeHidden();
    await expect(tarjeta).toContainText('pagado $195');
    await expect(tarjeta.locator('.dd-insignia')).toHaveText('Apartado');
  });

  await test.step('la existencia de Her-Vaz T30 baja 1 y hay movimiento Salida "Apartado AP-000001"', async () => {
    expect(await existencia(page, 'DD-1110', 30, SUC['Her-Vaz'])).toBe(antes - 1);
    const m = await (await page.request.get('/api/v1/movimientos?tipo=Salida')).json();
    const salida = m.movimientos.find((x) => x.motivo === 'Apartado AP-000001');
    expect(salida).toMatchObject({ tipo: 'Salida', sku: 'DD-1110', talla: 30, pares: 1, usuario: 'vendedor' });
    await page.goto('/panel/movimientos?tipo=Salida');
    await expect(page.getByText('Apartado AP-000001').first()).toBeVisible();
    const ap = await (await page.request.get('/api/v1/movimientos?tipo=Apartado')).json();
    expect(ap.movimientos.map((x) => x.motivo)).toEqual(
      expect.arrayContaining(['Confirmó el apartado AP-000001 (cliente cli.e07)', 'Recibió anticipo de $195 del apartado AP-000001 (cliente cli.e07)']),
    );
  });
});

test('E07 · F7: anticipo justo en el mínimo ($130) se acepta; mayor que el total se rechaza', async ({ page, browser }, info) => {
  const cliente = await otraSesion(browser, srv, info);
  await crearCliente(cliente.page, srv, 'cli.f7');
  await cliente.page.request.post('/api/v1/apartados', { data: { sku: 'DD-1110', sucursalId: SUC['El Inge'], talla: 26, pares: 1 } });
  await cliente.ctx.close();
  await entrar(page, srv, 'vendedor');
  await page.goto('/panel/apartados');
  const tarjeta = page.locator('[data-dd-apartado]').first();
  const folio = await tarjeta.getAttribute('data-dd-apartado');
  await tarjeta.getByRole('button', { name: 'Anticipo recibido' }).click();
  const modal = page.locator('#dd-modal-anticipo');
  await modal.getByLabel('Anticipo recibido ($)').fill('1300');
  await modal.getByRole('button', { name: 'Registrar anticipo' }).click();
  await expect(modal.locator('[data-dd-error-de="monto"]')).not.toHaveText('');
  await modal.getByLabel('Anticipo recibido ($)').fill('130');
  await modal.getByRole('button', { name: 'Registrar anticipo' }).click();
  await esperarToast(page, 'Anticipo registrado');
  await expect(page.locator(`[data-dd-apartado="${folio}"]`)).toContainText('pagado $130');
});
