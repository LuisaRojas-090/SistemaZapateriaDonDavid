// Escenario 8 (§15): entregar el apartado cobra solo el saldo y aparece en el corte de caja junto con el anticipo.
import { test, expect, servidorPorArchivo, crearCliente, otraSesion, entrar, esperarToast, uuid, SUC } from './soporte/comun.js';

const srv = servidorPorArchivo();

test('E08 · Marcar recogido cobra $1,104 (saldo) y el corte muestra Venta + Anticipo = $1,299', async ({ page, browser }, info) => {
  const cliente = await otraSesion(browser, srv, info);
  await crearCliente(cliente.page, srv, 'cli.e08');
  await cliente.page.request.post('/api/v1/apartados', { data: { sku: 'DD-1110', sucursalId: SUC['Her-Vaz'], talla: 30, pares: 1 } });
  await cliente.ctx.close();

  await entrar(page, srv, 'admin');
  const conf = await page.request.post('/api/v1/apartados/AP-000001/confirmacion', { data: { idOperacion: uuid() } });
  expect(conf.status()).toBe(200);
  const ant = await page.request.post('/api/v1/apartados/AP-000001/anticipo', { data: { monto: 195, formaPago: 'Transferencia', idOperacion: uuid() } });
  expect(ant.status()).toBe(200);

  await page.goto('/panel/apartados');
  const tarjeta = page.locator('[data-dd-apartado="AP-000001"]');
  await tarjeta.getByRole('button', { name: 'Marcar recogido' }).click();
  const modal = page.locator('#dd-modal-entrega');
  await expect(modal).toBeVisible();
  await expect(modal.locator('[data-dd-entrega="total"]')).toHaveText('$1,299');
  await expect(modal.locator('[data-dd-entrega="anticipo"]')).toHaveText('$195');
  await expect(modal.locator('[data-dd-entrega="saldo"]')).toHaveText('$1,104');
  await modal.getByLabel('Forma de pago').selectOption('Efectivo');
  const boton = modal.getByRole('button', { name: 'Cobrar saldo y entregar' });
  // Doble clic no debe duplicar la venta
  await boton.dblclick();
  await esperarToast(page, 'Apartado entregado');
  await expect(page.locator('[data-dd-apartado="AP-000001"] [data-dd-accion="entregar"]')).toHaveCount(0);

  await test.step('venta por el saldo con origen Apartado; una sola', async () => {
    const { ventas } = await (await page.request.get('/api/v1/ventas')).json();
    expect(ventas).toHaveLength(1);
    expect(ventas[0]).toMatchObject({ folio: 'V-000001', origen: 'Apartado', apartadoFolio: 'AP-000001', total: 1104, formaPago: 'Efectivo' });
    expect(ventas[0].partidas[0]).toMatchObject({ sku: 'DD-1110', talla: 30, pares: 1, precioUnitario: 1104 });
  });

  await test.step('K1: corte de caja con "Anticipo · Transferencia $195" y venta Efectivo $1,104; total $1,299', async () => {
    await page.goto('/panel/informes');
    const corte = page.getByRole('region', { name: 'Corte de caja del día' });
    await expect(corte).toContainText('Her-Vaz');
    await expect(corte).toContainText('Anticipo');
    await expect(corte).toContainText('Transferencia');
    await expect(corte).toContainText('$195');
    await expect(corte).toContainText('Efectivo');
    await expect(corte).toContainText('$1,104');
    await expect(corte).toContainText('$1,299');
    const ventasHoy = page.getByRole('region', { name: 'Ventas realizadas hoy' });
    await expect(ventasHoy).toContainText('V-000001');
    // "Dinero vendido hoy" = ventas (sin anticipos)
    await expect(page.locator('main')).toContainText('$1,104');
  });

  await test.step('movimientos: Venta "Apartado recogido AP-000001" y "Entregó al cliente…"', async () => {
    const v = await (await page.request.get('/api/v1/movimientos?tipo=Venta')).json();
    expect(v.movimientos.map((m) => m.motivo)).toContain('Apartado recogido AP-000001');
    const a = await (await page.request.get('/api/v1/movimientos?tipo=Apartado')).json();
    expect(a.movimientos.map((m) => m.motivo)).toContain('Entregó al cliente el apartado AP-000001 (cliente cli.e08)');
  });
});
