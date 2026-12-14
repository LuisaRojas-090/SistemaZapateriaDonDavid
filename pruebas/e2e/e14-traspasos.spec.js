// Escenario 14 (§15): traspaso Don David → Her-Vaz: baja en origen, "En tránsito", el vendedor de El Inge no puede
// recibirlo, alguien de Her-Vaz lo recibe y suma; otro traspaso cancelado regresa al origen. También F9.
import { test, expect, servidorPorArchivo, entrar, otraSesion, cambiarTrabajandoEn, esperarToast, aceptarConfirmacion, existencia, SUC } from './soporte/comun.js';

const srv = servidorPorArchivo();

async function elegir(select, texto) {
  await select.selectOption(await select.locator('option', { hasText: texto }).first().getAttribute('value'));
}

test('E14 · envío → En tránsito → El Inge no recibe → Her-Vaz recibe → otro envío cancelado', async ({ page, browser }, info) => {
  await entrar(page, srv, 'admin');
  const ddAntes = await existencia(page, 'DD-1110', 27, SUC['Don David']);
  const hvAntes = await existencia(page, 'DD-1110', 27, SUC['Her-Vaz']);

  await test.step('admin envía 2 pares DD-1110 T27 de Don David a Her-Vaz', async () => {
    await page.goto('/panel/traspasos');
    const f = page.getByRole('region', { name: 'Nuevo envío' });
    await elegir(f.getByLabel('Sucursal origen'), 'Don David');
    await elegir(f.getByLabel('Sucursal destino'), 'Her-Vaz');
    await elegir(f.getByLabel('Modelo'), 'DD-1110 · Bota Roper Piel Miel');
    await elegir(f.getByLabel('Talla'), 'Talla 27 (');
    await f.getByLabel('Pares').fill('2');
    await f.getByLabel('Nota (opcional)').fill('lo lleva Pedro');
    await f.getByRole('button', { name: 'Enviar traspaso' }).click();
    await esperarToast(page, 'Traspaso enviado');
    const card = page.locator('[data-dd-traspaso="T-000001"]');
    await expect(card).toContainText('En tránsito');
    await expect(card).toContainText('Bota Roper Piel Miel · talla 27 × 2');
    await expect(card).toContainText('Don David → Her-Vaz');
    await expect(page.getByText('1 en tránsito')).toBeVisible();
    expect(await existencia(page, 'DD-1110', 27, SUC['Don David'])).toBe(ddAntes - 2);
    expect(await existencia(page, 'DD-1110', 27, SUC['Her-Vaz'])).toBe(hvAntes);
  });

  const vend = await otraSesion(browser, srv, info, 'vendedor');
  await test.step('el vendedor de El Inge no puede recibirlo (sin botón y 403 por API)', async () => {
    await vend.page.goto('/panel/traspasos');
    const card = vend.page.locator('[data-dd-traspaso="T-000001"]');
    await expect(card).toBeVisible();
    await expect(card.locator('[data-dd-accion="recibir"]')).toHaveCount(0);
    await expect(card).toContainText('La recepción la confirma alguien en Her-Vaz');
    const r = await vend.page.request.post('/api/v1/traspasos/T-000001/recepcion');
    expect(r.status()).toBe(403);
  });

  await test.step('con "Trabajando en" Her-Vaz lo recibe y suma al destino', async () => {
    await cambiarTrabajandoEn(vend.page, 'Her-Vaz');
    const card = vend.page.locator('[data-dd-traspaso="T-000001"]');
    await card.getByRole('button', { name: 'Confirmar recepción en Her-Vaz' }).click();
    await esperarToast(vend.page, 'Recepción confirmada');
    await expect(card).toContainText('Recibido');
    await expect(card).toContainText('Recibió:');
    expect(await existencia(page, 'DD-1110', 27, SUC['Her-Vaz'])).toBe(hvAntes + 2);
    const doble = await vend.page.request.post('/api/v1/traspasos/T-000001/recepcion');
    expect(doble.status()).toBe(409);
  });
  await vend.ctx.close();

  await test.step('el encargado envía otro y lo cancela: regresa al origen', async () => {
    const enc = await otraSesion(browser, srv, info, 'encargado');
    await enc.page.goto('/panel/traspasos');
    const f = enc.page.getByRole('region', { name: 'Nuevo envío' });
    await expect(f.getByLabel('Sucursal origen')).toBeDisabled();
    await elegir(f.getByLabel('Sucursal destino'), 'El Inge');
    await elegir(f.getByLabel('Modelo'), 'DD-1045');
    await elegir(f.getByLabel('Talla'), 'Talla 25 (');
    const antes = await existencia(enc.page, 'DD-1045', 25, SUC['Don David']);
    await f.getByRole('button', { name: 'Enviar traspaso' }).click();
    await esperarToast(enc.page, 'Traspaso enviado');
    expect(await existencia(enc.page, 'DD-1045', 25, SUC['Don David'])).toBe(antes - 1);
    const card = enc.page.locator('[data-dd-traspaso="T-000002"]');
    await card.getByRole('button', { name: 'Cancelar envío' }).click();
    await aceptarConfirmacion(enc.page, 'Cancelar envío');
    await esperarToast(enc.page, 'Traspaso cancelado');
    await expect(card).toContainText('Cancelado');
    expect(await existencia(enc.page, 'DD-1045', 25, SUC['Don David'])).toBe(antes);
    await enc.ctx.close();
  });

  await test.step('bitácora: Envío, Recepción y Cancelación con sus textos', async () => {
    const { movimientos } = await (await page.request.get('/api/v1/movimientos?tipo=Traspaso')).json();
    const motivos = movimientos.map((m) => m.motivo);
    expect(motivos).toEqual(
      expect.arrayContaining([
        'Envío T-000001: sale de Don David hacia Her-Vaz',
        'Recepción T-000001: llegó a Her-Vaz desde Don David',
        'Envío T-000002: sale de Don David hacia El Inge',
        'Cancelación T-000002: regresan a Don David',
      ]),
    );
  });
});

test('E14 · F9: destino igual al origen y pares por encima de la existencia se rechazan', async ({ page }) => {
  await entrar(page, srv, 'admin');
  await page.goto('/panel/traspasos');
  const f = page.getByRole('region', { name: 'Nuevo envío' });
  await expect(f.getByLabel('Sucursal destino').locator('option', { hasText: 'Don David' })).toHaveCount(0);
  await f.getByRole('button', { name: 'Enviar traspaso' }).click();
  await expect(f.getByText('Elige la sucursal destino.').first()).toBeVisible();
  await elegir(f.getByLabel('Sucursal destino'), 'Her-Vaz');
  await elegir(f.getByLabel('Talla'), 'Talla 26 ('); // DD-1045 T26: 2 pares
  await f.getByLabel('Pares').fill('3');
  await f.getByRole('button', { name: 'Enviar traspaso' }).click();
  await expect(f.getByText('Solo hay 2 par(es) de esa talla en Don David.').or(f.getByText(/Solo hay 2 par/)).first()).toBeVisible();
  await f.getByLabel('Pares').fill('0');
  await f.getByRole('button', { name: 'Enviar traspaso' }).click();
  await expect(f.getByText('La cantidad debe ser al menos 1.').first()).toBeVisible();
  const r = await page.request.post('/api/v1/traspasos', { data: { origen: SUC['Don David'], destino: SUC['Don David'], sku: 'DD-1045', talla: 25, pares: 1 } });
  expect(r.status()).toBe(400);
});

// Regresión de D-006 (§13.4, §9 F9): el marcador "Selecciona destino" cabe completo en el select (sin cortes) en ambos tamaños.
test('E14 · D-006 · "Sucursal destino" muestra "Selecciona destino" sin cortarse', async ({ page }) => {
  await entrar(page, srv, 'admin');
  await page.goto('/panel/traspasos');
  const sel = page.getByRole('region', { name: 'Nuevo envío' }).getByLabel('Sucursal destino');
  await expect(sel.locator('option:checked')).toHaveText('Selecciona destino');
  const m = await sel.evaluate((el) => {
    const cs = getComputedStyle(el);
    const ctx = document.createElement('canvas').getContext('2d');
    ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const texto = el.options[el.selectedIndex].text;
    return { texto: Math.ceil(ctx.measureText(texto).width), disponible: el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) };
  });
  expect(m.texto, `texto ${m.texto} px vs. espacio ${m.disponible} px`).toBeLessThanOrEqual(m.disponible);
});
