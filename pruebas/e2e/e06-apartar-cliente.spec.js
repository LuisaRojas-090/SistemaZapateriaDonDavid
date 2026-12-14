// Escenario 6 (§15): un cliente aparta DD-1110 talla 30 en Her-Vaz; repetir la misma solicitud muestra
// "Ya tenías esta solicitud"; abrir WhatsApp cambia el estado. También F4 (límites 0, 1, 5, 6) y guardias de P4.
import { test, expect, servidorPorArchivo, crearCliente, entrar, WHATSAPP } from './soporte/comun.js';

const srv = servidorPorArchivo();

test('E06 · apartar DD-1110 t30 en Her-Vaz → duplicado → WhatsApp abierto', async ({ page, context }) => {
  await crearCliente(page, srv, 'cli.e06', 'Carla Méndez');
  // wa.me no se visita de verdad: se responde una página local.
  await context.route(/^https:\/\/wa\.me\//, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<title>wa</title>ok' }));

  await test.step('detalle → "Apartar talla 30 en Her-Vaz"', async () => {
    await page.goto('/producto/DD-1110?suc=Her-Vaz&talla=30');
    await page.getByRole('link', { name: 'Apartar talla 30 en Her-Vaz' }).click();
    await expect(page).toHaveURL(/\/apartar\/DD-1110\?/);
  });

  const registrar = async () => {
    await expect(page.locator('#dd-apartar-sucursal')).toHaveValue('3');
    await expect(page.locator('#dd-apartar-talla')).toHaveValue('30');
    await page.getByRole('button', { name: 'Continuar' }).click();
    const resumen = page.locator('[data-dd-paso="2"]');
    await expect(resumen).toBeVisible();
    await expect(resumen.locator('[data-dd-resumen="producto"]')).toContainText('talla 30 × 1');
    await expect(resumen.locator('[data-dd-resumen="total"]')).toHaveText('$1,299');
    await expect(resumen.locator('[data-dd-resumen="sucursal"]')).toHaveText('Her-Vaz');
    await expect(resumen.locator('[data-dd-resumen="anticipo"]')).toHaveText('$195');
    await expect(resumen.getByText('El plazo es de 30 días (hasta 60 si la sucursal lo autoriza).', { exact: false })).toBeVisible();
    await page.getByRole('button', { name: 'Registrar solicitud' }).click();
    await expect(page.locator('[data-dd-paso="3"]')).toBeVisible();
  };

  await test.step('paso 1 → 2 → 3: "Solicitud registrada · AP-000001"', async () => {
    await registrar();
    await expect(page.locator('[data-dd-titulo-folio]')).toHaveText('Solicitud registrada · AP-000001');
    await expect(page.getByText('Falta el anticipo de $195 en sucursal.')).toBeVisible();
  });

  await test.step('repetir la misma solicitud → "Ya tenías esta solicitud · AP-000001"', async () => {
    await page.goto('/apartar/DD-1110?talla=30&suc=Her-Vaz');
    await registrar();
    await expect(page.locator('[data-dd-titulo-folio]')).toHaveText('Ya tenías esta solicitud · AP-000001');
  });

  await test.step('abrir WhatsApp → pestaña con el mensaje y estado "WhatsApp abierto"', async () => {
    const [popup] = await Promise.all([context.waitForEvent('page'), page.getByRole('link', { name: 'Abrir WhatsApp con el mensaje' }).click()]);
    await popup.waitForLoadState('domcontentloaded');
    const url = new URL(popup.url());
    expect(url.hostname).toBe('wa.me');
    expect(url.pathname).toBe(`/52${WHATSAPP}`);
    // "<n> par(es)" de la §8.1 se lee como plural: "1 par" / "2 pares".
    expect(url.searchParams.get('text')).toMatch(
      /^Hola, soy Carla Méndez \(cli\.e06\)\. Quiero apartar: Bota Roper Piel Miel \(DD-1110\), talla 30, 1 par(\(es\))?, sucursal Her-Vaz\. Folio AP-000001\. Anticipo 15%: \$195\.$/,
    );
    await popup.close();
    const r = await page.request.get('/api/v1/mis-apartados');
    const { apartados } = await r.json();
    expect(apartados).toHaveLength(1);
    expect(apartados[0].estado).toBe('WhatsApp abierto');
  });

  await test.step('P5 "Mis apartados" muestra folio, detalle e insignia', async () => {
    await page.goto('/mis-apartados');
    const art = page.locator('main article, main li').filter({ hasText: 'AP-000001' }).first();
    await expect(art).toContainText(/Talla 30 · 1 par(\(es\))? · Her-Vaz/);
    await expect(art).toContainText('Anticipo $195');
    await expect(art).toContainText('WhatsApp abierto');
  });
});

test('E06 · F4: cantidad 0 y 6 se rechazan; 1 y 5 se aceptan; "Atrás" conserva lo elegido', async ({ page }) => {
  await crearCliente(page, srv, 'cli.f4');
  await page.goto('/apartar/DD-1201?suc=Her-Vaz&talla=26'); // 6 pares en la semilla
  const pares = page.locator('#dd-apartar-pares');
  const paso2 = page.locator('[data-dd-paso="2"]');
  for (const malo of ['0', '6']) {
    await pares.fill(malo);
    await page.getByRole('button', { name: 'Continuar' }).click();
    await expect(paso2, `cantidad ${malo} no debe avanzar`).toBeHidden();
    await expect(page.locator('[data-dd-error-de="pares"]')).not.toHaveText('');
  }
  for (const bueno of ['1', '5']) {
    await pares.fill(bueno);
    await page.getByRole('button', { name: 'Continuar' }).click();
    await expect(paso2).toBeVisible();
    await expect(paso2.locator('[data-dd-resumen="producto"]')).toContainText(`× ${bueno}`);
    await page.getByRole('button', { name: 'Atrás' }).click();
    await expect(pares).toHaveValue(bueno);
    await expect(page.locator('#dd-apartar-sucursal')).toHaveValue('3');
    await expect(page.locator('#dd-apartar-talla')).toHaveValue('26');
  }
});

test('E06 · P4 guardias: sin modelo, sin sesión y sesión de personal', async ({ page, context }) => {
  await page.goto('/apartar/NO-EXISTE');
  await expect(page.getByText('Elige primero un modelo.').first()).toBeVisible();
  await page.goto('/apartar/DD-1110');
  await expect(page.getByRole('heading', { name: 'Inicia sesión para apartar' })).toBeVisible();
  await entrar(page, srv, 'vendedor');
  await page.goto('/apartar/DD-1110');
  await expect(page.getByRole('heading', { name: 'Solo los clientes pueden apartar' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cerrar sesión' })).toBeVisible();
  const r = await page.request.post('/api/v1/apartados', { data: { sku: 'DD-1110', sucursalId: 3, talla: 30, pares: 1 } });
  expect(r.status()).toBe(403);
  await context.clearCookies();
});
