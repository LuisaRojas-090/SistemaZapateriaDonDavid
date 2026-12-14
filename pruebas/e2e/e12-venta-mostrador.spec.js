// Escenario 12 (§15): venta en mostrador de 2 modelos: descuenta existencia, folio consecutivo, aparece en informes
// y movimientos. También K3: M-VE-01 con ticket vacío, agregar el mismo SKU/talla suma 1, doble clic no duplica.
import { test, expect, servidorPorArchivo, entrar, otraSesion, existencia, SUC } from './soporte/comun.js';

const srv = servidorPorArchivo();

async function agregar(page, nombre, talla) {
  const tarjeta = page.getByRole('article', { name: nombre });
  const sel = tarjeta.getByLabel('Talla');
  await sel.selectOption(await sel.locator('option', { hasText: `Talla ${talla} (` }).getAttribute('value'));
  await tarjeta.getByRole('button', { name: 'Agregar' }).click();
}

test('E12 · vendedor (El Inge) vende 2 modelos → V-000001, existencias, Informes y Movimientos', async ({ page, browser }, info) => {
  await entrar(page, srv, 'vendedor');
  await page.goto('/panel/punto-de-venta');
  await expect(page.getByText('Mostrando existencias de tu sucursal asignada')).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Sucursal' })).toBeDisabled();
  const ticket = page.getByRole('region', { name: /Ticket/ });

  await test.step('ticket vacío → M-VE-01', async () => {
    await expect(ticket.getByText('El ticket está vacío.')).toBeVisible();
    await page.getByRole('button', { name: 'Cobrar y finalizar venta' }).click();
    await expect(page.getByText('Agrega al menos un artículo al ticket.').first()).toBeVisible();
  });

  const antes1110 = await existencia(page, 'DD-1110', 26, SUC['El Inge']);
  const antes1045 = await existencia(page, 'DD-1045', 27, SUC['El Inge']);

  await test.step('agrega DD-1110 T26 dos veces (suma 1) y DD-1045 T27; disponibles se recalculan', async () => {
    await agregar(page, 'Bota Roper Piel Miel', 26);
    await agregar(page, 'Bota Roper Piel Miel', 26);
    await agregar(page, 'Mocasín Piel Clásico', 27);
    await expect(page.getByRole('article', { name: 'Bota Roper Piel Miel' }).getByLabel('Talla')).toContainText(`Talla 26 (${antes1110 - 2} disp)`);
    await expect(ticket).toContainText('$2,598'); // 2 × 1,299
    await expect(ticket.getByRole('status').first()).toHaveText('$3,497'); // + 899
    await ticket.getByRole('button', { name: 'Quitar un par' }).first().click();
    await expect(ticket.getByRole('status').first()).toHaveText('$2,198');
    await page.getByLabel('Forma de pago').selectOption('Tarjeta de débito');
  });

  await test.step('cobrar (doble clic) → "Venta realizada. Folio V-000001 · $2,198 · Tarjeta de débito", una sola venta', async () => {
    await page.getByRole('button', { name: 'Cobrar y finalizar venta' }).dblclick();
    await expect(page.getByText('Venta realizada. Folio V-000001 · $2,198 · Tarjeta de débito').first()).toBeVisible();
    await expect(ticket.getByText('El ticket está vacío.')).toBeVisible();
    expect(await existencia(page, 'DD-1110', 26, SUC['El Inge'])).toBe(antes1110 - 1);
    expect(await existencia(page, 'DD-1045', 27, SUC['El Inge'])).toBe(antes1045 - 1);
  });

  await test.step('segunda venta → folio consecutivo V-000002', async () => {
    await agregar(page, 'Botín Rodeo Punta Cuadrada', 26);
    await page.getByRole('button', { name: 'Cobrar y finalizar venta' }).click();
    await expect(page.getByText(/Venta realizada\. Folio V-000002 · \$1,250 · Efectivo/).first()).toBeVisible();
  });

  await test.step('Movimientos: un "Venta en mostrador" por partida, con quién y dónde', async () => {
    await page.goto('/panel/movimientos?tipo=Venta');
    await expect(page.getByText('Venta en mostrador').first()).toBeVisible();
    const { movimientos } = await (await page.request.get('/api/v1/movimientos?tipo=Venta')).json();
    expect(movimientos.filter((m) => m.motivo === 'Venta en mostrador')).toHaveLength(3);
    expect(movimientos[0]).toMatchObject({ usuario: 'vendedor', rol: 'vendedor', sucursalId: SUC['El Inge'] });
    await expect(page.locator('main')).toContainText('Vendedor El Inge');
  });

  await test.step('Informes (admin): ventas de hoy, dinero vendido y corte', async () => {
    // otraSesion aplica la caché de fuentes: con D-002 corregido el SW descarga Material Symbols (~9 s en esta red).
    const { ctx: admin, page: p } = await otraSesion(browser, srv, info, 'admin');
    await p.goto('/panel/informes');
    const hoy = p.getByRole('region', { name: 'Ventas realizadas hoy' });
    await expect(hoy).toContainText('V-000001');
    await expect(hoy).toContainText('V-000002');
    await expect(hoy).toContainText('El Inge');
    await expect(p.locator('main')).toContainText('$3,448'); // 2,198 + 1,250
    await expect(p.getByRole('region', { name: 'Corte de caja del día' })).toContainText('Tarjeta de débito');
    await admin.close();
  });
});

test('E12 · K3 admin: elige sucursal; cambiar de sucursal con ticket pide confirmar y lo vacía', async ({ page }) => {
  await entrar(page, srv, 'admin');
  await page.goto('/panel/punto-de-venta');
  await expect(page.getByText('Elige la sucursal en la que se realiza la venta')).toBeVisible();
  await agregar(page, 'Mocasín Piel Clásico', 25);
  await page.getByRole('combobox', { name: 'Sucursal' }).selectOption({ label: 'Her-Vaz' });
  const dialogo = page.locator('dialog[open]').last();
  await expect(dialogo).toBeVisible();
  await dialogo.getByRole('button').filter({ hasNotText: 'Cancelar' }).filter({ hasNotText: /^$/ }).last().click();
  await expect(page.getByRole('region', { name: /Ticket/ }).getByText('El ticket está vacío.')).toBeVisible();
  await expect(page.getByText(/modelos en Her-Vaz/)).toBeVisible();
});
