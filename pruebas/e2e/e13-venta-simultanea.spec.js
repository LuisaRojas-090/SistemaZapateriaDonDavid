// Escenario 13 (§15): dos ventas simultáneas por el último par: una se aplica y la otra recibe M-VE-02
// (sin existencias negativas). El ticket rechazado se conserva.
import { test, expect, servidorPorArchivo, entrar, otraSesion, cambiarTrabajandoEn, existencia, uuid, SUC } from './soporte/comun.js';

const srv = servidorPorArchivo();

test('E13 · admin y vendedor cobran a la vez el último par de DD-1110 T30 en Her-Vaz', async ({ page, browser }, info) => {
  await entrar(page, srv, 'admin');
  // Deja 1 solo par (3 en la semilla)
  const r = await page.request.post('/api/v1/ventas', {
    data: { sucursalId: SUC['Her-Vaz'], formaPago: 'Efectivo', partidas: [{ sku: 'DD-1110', talla: 30, pares: 2 }], idOperacion: uuid() },
  });
  expect(r.status()).toBe(201);
  expect(await existencia(page, 'DD-1110', 30, SUC['Her-Vaz'])).toBe(1);

  const vend = await otraSesion(browser, srv, info, 'vendedor');
  await vend.page.goto('/panel/punto-de-venta');
  await cambiarTrabajandoEn(vend.page, 'Her-Vaz');

  await page.goto('/panel/punto-de-venta');
  await page.getByRole('combobox', { name: 'Sucursal' }).selectOption({ label: 'Her-Vaz' });

  for (const p of [page, vend.page]) {
    const t = p.getByRole('article', { name: 'Bota Roper Piel Miel' });
    const sel = t.getByLabel('Talla');
    await sel.selectOption(await sel.locator('option', { hasText: 'Talla 30 (' }).getAttribute('value'));
    await t.getByRole('button', { name: 'Agregar' }).click();
    await expect(p.getByRole('region', { name: /Ticket/ })).toContainText('Bota Roper Piel Miel');
    await expect(t.getByLabel('Talla').locator('option', { hasText: 'Talla 30 (' })).toHaveCount(0); // 1 − 1 en ticket
  }

  await Promise.all([
    page.getByRole('button', { name: 'Cobrar y finalizar venta' }).click(),
    vend.page.getByRole('button', { name: 'Cobrar y finalizar venta' }).click(),
  ]);

  const M_VE_02 = 'Ya no hay existencia suficiente de Bota Roper Piel Miel talla 30.';
  const resultado = async (p) => {
    const ok = p.getByText(/Venta realizada\. Folio V-0000\d\d/).first();
    const error = p.getByText(M_VE_02).first();
    await expect(ok.or(error)).toBeVisible();
    return (await ok.isVisible()) ? 'ok' : 'conflicto';
  };
  const resultados = [await resultado(page), await resultado(vend.page)].sort();
  expect(resultados).toEqual(['conflicto', 'ok']);

  expect(await existencia(page, 'DD-1110', 30, SUC['Her-Vaz'])).toBe(0);
  const { ventas } = await (await page.request.get(`/api/v1/ventas?sucursal=${SUC['Her-Vaz']}`)).json();
  expect(ventas).toHaveLength(2); // la de preparación + una sola de las simultáneas

  // Quien recibió M-VE-02 conserva su ticket
  const perdedor = (await page.getByText(M_VE_02).first().isVisible()) ? page : vend.page;
  await expect(perdedor.getByRole('region', { name: /Ticket/ })).toContainText('Bota Roper Piel Miel');
  await vend.ctx.close();
});
