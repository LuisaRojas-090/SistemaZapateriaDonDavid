// Escenario 16 (§15): desactivar El Inge: desaparece del catálogo y de los destinos; la principal no se puede desactivar.
// También 6.16: no aparece para apartar ni para asignar empleados nuevos. F10 (nueva sucursal).
import { test, expect, servidorPorArchivo, entrar, crearCliente, otraSesion, esperarToast, aceptarConfirmacion, esCelular, SUC } from './soporte/comun.js';

const srv = servidorPorArchivo();

test('E16 · desactivar El Inge → fuera de catálogo, detalle, apartar, destinos y empleados; principal no', async ({ page, browser }, info) => {
  await entrar(page, srv, 'admin');
  await page.goto('/panel/sucursales');

  await test.step('la principal no tiene "Desactivar" y la API responde M-SU-03', async () => {
    const principal = page.getByRole('article', { name: 'Don David' });
    await expect(principal).toContainText('Principal');
    await expect(principal.getByRole('button', { name: /Desactivar/ })).toHaveCount(0);
    const r = await page.request.patch(`/api/v1/sucursales/${SUC['Don David']}`, { data: { activa: false } });
    expect(r.status()).toBe(409);
    expect((await r.json()).error.mensaje).toBe('La sucursal principal no se puede desactivar.');
  });

  await test.step('desactivar El Inge con confirmación', async () => {
    const card = page.getByRole('article', { name: 'El Inge' });
    await card.getByRole('button', { name: 'Desactivar El Inge' }).click();
    await aceptarConfirmacion(page, 'Desactivar');
    await expect(card).toContainText('Inactiva');
    await expect(card.getByRole('link', { name: /Agregar producto/ })).toHaveCount(0); // solo activas
  });

  await test.step('catálogo: sin filtro ni chips de El Inge', async () => {
    const pub = await otraSesion(browser, srv, info);
    await pub.page.goto('/catalogo');
    if (esCelular(pub.page)) await pub.page.locator('[data-dd-boton-filtros]').click();
    const grupo = pub.page.getByRole('group', { name: 'Disponible en sucursal (para apartar)' });
    await expect(grupo.getByLabel('Don David')).toBeAttached();
    await expect(grupo.getByLabel('El Inge')).toHaveCount(0);
    await expect(pub.page.locator('[data-dd-chip-sucursal="El Inge"]')).toHaveCount(0);
    await pub.page.goto('/producto/DD-1110');
    await expect(pub.page.getByRole('radio', { name: /^El Inge/ })).toHaveCount(0);
    // DD-1067 solo tenía Don David y El Inge; sigue disponible por Don David
    await crearCliente(pub.page, srv, 'cli.e16');
    await pub.page.goto('/apartar/DD-1110');
    await expect(pub.page.locator('#dd-apartar-sucursal option', { hasText: 'El Inge' })).toHaveCount(0);
    const ap = await pub.page.request.post('/api/v1/apartados', { data: { sku: 'DD-1110', sucursalId: SUC['El Inge'], talla: 26, pares: 1 } });
    expect(ap.status()).toBeGreaterThanOrEqual(400);
    await pub.ctx.close();
  });

  await test.step('K5: El Inge no es destino; K8: no se asigna a empleados nuevos', async () => {
    await page.goto('/panel/traspasos');
    await expect(page.getByLabel('Sucursal destino').locator('option', { hasText: 'El Inge' })).toHaveCount(0);
    await page.goto('/panel/empleados');
    await expect(page.getByRole('region', { name: 'Nuevo empleado' }).getByLabel('Sucursal').locator('option', { hasText: 'El Inge' })).toHaveCount(0);
  });

  await test.step('reactivar El Inge la devuelve al catálogo', async () => {
    await page.goto('/panel/sucursales');
    await page.getByRole('article', { name: 'El Inge' }).getByRole('button', { name: /Activar/ }).click();
    await expect(page.getByRole('article', { name: 'El Inge' })).toContainText('Activa');
    const { sucursales } = await (await page.request.get('/api/v1/catalogo/filtros')).json();
    expect(sucursales.map((s) => s.nombre)).toContain('El Inge');
  });
});

test('E16 · F10: nombre obligatorio, duplicado sin distinguir mayúsculas, WhatsApp de 10 dígitos', async ({ page }) => {
  await entrar(page, srv, 'admin');
  await page.goto('/panel/sucursales');
  const f = page.getByRole('region', { name: 'Nueva sucursal' });
  await f.getByRole('button', { name: 'Agregar sucursal' }).click();
  await expect(f.getByText('Escribe el nombre de la sucursal.').or(f.getByText('Este campo es obligatorio.')).first()).toBeVisible();
  await f.getByLabel('Nueva sucursal').fill('her-vaz');
  await f.getByLabel('WhatsApp de la sucursal').fill('12345');
  await f.getByRole('button', { name: 'Agregar sucursal' }).click();
  await expect(f.locator('[data-dd-error-de="whatsapp"]')).not.toHaveText('');
  await f.getByLabel('WhatsApp de la sucursal').fill('4181112233');
  await f.getByRole('button', { name: 'Agregar sucursal' }).click();
  await expect(f.getByText('Esa sucursal ya existe.').first()).toBeVisible();
  await f.getByLabel('Nueva sucursal').fill('Centro QA');
  await f.getByRole('button', { name: 'Agregar sucursal' }).click();
  await esperarToast(page, 'Sucursal agregada');
  await expect(page.getByRole('article', { name: 'Centro QA' })).toContainText('Activa');
});
