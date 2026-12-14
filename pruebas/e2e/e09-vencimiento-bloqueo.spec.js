// Escenario 9 (§15): vencer (simulación) dos apartados confirmados del mismo cliente lo bloquea; no puede apartar;
// el admin lo desbloquea y puede apartar de nuevo. También K7 (§8.2) y P5 bloqueado.
import { test, expect, servidorPorArchivo, crearCliente, otraSesion, entrar, esperarToast, aceptarConfirmacion, uuid, SUC } from './soporte/comun.js';

const srv = servidorPorArchivo();

test('E09 · 2 vencidos → bloqueado (P4, P5, API) → admin desbloquea en K7 → vuelve a apartar', async ({ page, browser }, info) => {
  const cliente = await otraSesion(browser, srv, info);
  await crearCliente(cliente.page, srv, 'cli.e09', 'Daniel Ruiz', '4189998877');
  for (const [sku, talla] of [['DD-1110', 30], ['DD-1201', 26]]) {
    const r = await cliente.page.request.post('/api/v1/apartados', { data: { sku, sucursalId: SUC['Her-Vaz'], talla, pares: 1 } });
    expect(r.status()).toBe(201);
  }

  await entrar(page, srv, 'admin');
  for (const folio of ['AP-000001', 'AP-000002']) {
    expect((await page.request.post(`/api/v1/apartados/${folio}/confirmacion`, { data: { idOperacion: uuid() } })).status()).toBe(200);
  }

  await test.step('admin: "Vencer (simulación)" en los dos (con confirmación)', async () => {
    await page.goto('/panel/apartados');
    for (const folio of ['AP-000001', 'AP-000002']) {
      const t = page.locator(`[data-dd-apartado="${folio}"]`);
      await t.getByRole('button', { name: 'Vencer (simulación)' }).click();
      await aceptarConfirmacion(page, 'Vencer');
      await expect(page.locator(`[data-dd-apartado="${folio}"] .dd-insignia`)).toHaveText('Vencido');
      await expect(page.locator(`[data-dd-apartado="${folio}"] [data-dd-accion]`)).toHaveCount(0);
    }
    await page.getByLabel('Estado').selectOption('Vencido');
    await page.getByRole('button', { name: 'Filtrar' }).click();
    await expect(page.locator('[data-dd-apartado]')).toHaveCount(2);
  });

  const motivo = '2 apartados vencidos sin recoger (AP-000001, AP-000002)';
  await test.step('el cliente queda bloqueado: P4, P5 y API (M-AP-06)', async () => {
    await cliente.page.goto('/apartar/DD-1202?suc=Her-Vaz&talla=25');
    await expect(cliente.page.getByRole('heading', { name: 'Tu cuenta está bloqueada para apartar' })).toBeVisible();
    await expect(cliente.page.getByText(`Motivo: ${motivo}`)).toBeVisible();
    await expect(cliente.page.getByText('Acude a una sucursal para que el administrador revise tu caso.')).toBeVisible();
    await cliente.page.goto('/mis-apartados');
    await expect(cliente.page.getByText(`Tu cuenta está bloqueada para apartar. ${motivo}`)).toBeVisible();
    const r = await cliente.page.request.post('/api/v1/apartados', { data: { sku: 'DD-1202', sucursalId: SUC['Her-Vaz'], talla: 25, pares: 1 } });
    expect(r.status()).toBe(403);
    expect((await r.json()).error.mensaje).toBe('Tu cuenta está bloqueada para apartar.');
  });

  await test.step('K7: tarjeta Bloqueado con motivo e incumplimientos 2/2 → Desbloquear', async () => {
    await page.goto('/panel/clientes');
    const t = page.locator('main article').filter({ hasText: 'cli.e09' });
    await expect(t).toContainText('Bloqueado');
    await expect(t).toContainText(/Tel\. 418 ?999 ?8877/);
    await expect(t).toContainText('Incumplimientos activos 2/2');
    await expect(t).toContainText(`Motivo: ${motivo}`);
    await t.getByRole('button', { name: /Desbloquear/ }).click();
    await expect(page.locator('dialog[open]').last()).toContainText('¿Desbloquear a cli.e09? Sus incumplimientos anteriores quedan en el historial pero ya no cuentan.');
    await aceptarConfirmacion(page, 'Desbloquear');
    await esperarToast(page, 'Cliente desbloqueado');
    await expect(t).toContainText('Activo');
    await expect(t).toContainText('Incumplimientos activos 0/2');
    await expect(t).toContainText('AP-000001');
  });

  await test.step('el cliente vuelve a apartar', async () => {
    await cliente.page.goto('/apartar/DD-1202?suc=Her-Vaz&talla=25');
    await cliente.page.getByRole('button', { name: 'Continuar' }).click();
    await cliente.page.getByRole('button', { name: 'Registrar solicitud' }).click();
    await expect(cliente.page.locator('[data-dd-titulo-folio]')).toHaveText('Solicitud registrada · AP-000003');
  });
  await cliente.ctx.close();
});
