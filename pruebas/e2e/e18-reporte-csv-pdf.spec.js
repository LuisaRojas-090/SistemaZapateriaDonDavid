// Escenario 18 (§15): reporte de 30 días: el CSV abre en Excel con acentos correctos; el PDF imprime sin barra ni controles.
// Revisión automática del CSV (BOM UTF-8, separador coma, secciones, nombre) y de los estilos de impresión.
// La apertura real en Excel es manual (ver docs/qa/trazabilidad.md, "Revisión manual").
import fs from 'node:fs';
import path from 'node:path';
import { test, expect, servidorPorArchivo, entrar, uuid, RAIZ, SUC } from './soporte/comun.js';

const srv = servidorPorArchivo();

test('E18 · reporte "Últimos 30 días": CSV con BOM y acentos; impresión sin barra ni controles', async ({ page }, info) => {
  await entrar(page, srv, 'admin');
  for (const [sku, talla, suc] of [['DD-1045', 25, 'Don David'], ['DD-1120', 24, 'Her-Vaz'], ['DD-1045', 26, 'El Inge']]) {
    const r = await page.request.post('/api/v1/ventas', { data: { sucursalId: SUC[suc], formaPago: 'Efectivo', partidas: [{ sku, talla, pares: 1 }], idOperacion: uuid() } });
    expect(r.status()).toBe(201);
  }
  await page.goto('/panel/informes');
  const region = page.getByRole('region', { name: 'Reporte de ventas y más vendidos' });
  await region.getByLabel('Periodo').selectOption({ label: 'Últimos 30 días' });
  await region.getByRole('button', { name: 'Ver reporte' }).click();
  await expect(region.getByText(/^Últimos 30 días · Todas las sucursales · generado \d\d\/\d\d\/\d{4} \d\d:\d\d$/)).toBeVisible();
  await expect(region).toContainText('Mocasín Piel Clásico');

  await test.step('CSV: nombre, BOM, comillas, secciones y acentos', async () => {
    const enlace = region.getByRole('link', { name: 'Excel (CSV)' });
    await expect(enlace).toHaveAttribute('href', /periodo=30/);
    const [descarga] = await Promise.all([page.waitForEvent('download'), enlace.click()]);
    expect(descarga.suggestedFilename()).toMatch(/^reporte-ventas-\d{4}-\d{2}-\d{2}\.csv$/);
    const destino = path.join(RAIZ, 'docs/qa/capturas/e18', `reporte-30-dias-${info.project.name}.csv`);
    fs.mkdirSync(path.dirname(destino), { recursive: true });
    await descarga.saveAs(destino);
    const bytes = fs.readFileSync(destino);
    expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const texto = bytes.toString('utf8').slice(1);
    expect(texto).toContain('MÁS VENDIDOS');
    expect(texto).toContain('VENTAS DEL PERIODO');
    expect(texto).toContain('"Mocasín Piel Clásico"');
    expect(texto).toContain('"Bota Cincelada con Girasoles"');
    expect(texto).toMatch(/"Posición","SKU","Modelo","Marca","Pares","Importe"/);
    expect(texto).toMatch(/"Folio","Fecha","Sucursal","SKU","Artículo","Talla","Cantidad","Subtotal","Forma de pago","Registró"/);
    expect(texto).not.toContain('Ã'); // sin doble codificación
  });

  await test.step('PDF: en impresión no hay barra, menú, filtros ni botones', async () => {
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('header, .dd-barra-panel').first()).toBeHidden();
    await expect(region.getByRole('button', { name: 'Ver reporte' })).toBeHidden();
    await expect(region.getByRole('link', { name: 'Excel (CSV)' })).toBeHidden();
    await expect(region.getByRole('button', { name: 'PDF' })).toBeHidden();
    await expect(page.locator('.dd-accesibilidad, [aria-label^="Accesibilidad"]').first()).toBeHidden();
    await expect(region).toContainText('Mocasín Piel Clásico');
    const dir = path.join(RAIZ, 'docs/qa/capturas/e18');
    await page.screenshot({ path: path.join(dir, `impresion-${info.project.name}.png`), fullPage: true });
    if (info.project.name === 'escritorio') await page.pdf({ path: path.join(dir, 'reporte-30-dias.pdf'), format: 'Letter', printBackground: true });
    await page.emulateMedia({ media: 'screen' });
  });

  await test.step('el botón PDF abre el cuadro de impresión del navegador', async () => {
    await page.evaluate(() => {
      window.__impreso = 0;
      window.print = () => { window.__impreso += 1; };
    });
    await region.getByRole('button', { name: 'PDF' }).click();
    expect(await page.evaluate(() => window.__impreso)).toBe(1);
  });
});

test('E18 · encargado: el reporte y el CSV solo traen su sucursal', async ({ page }) => {
  await entrar(page, srv, 'admin');
  await page.request.post('/api/v1/ventas', { data: { sucursalId: SUC['Her-Vaz'], formaPago: 'Efectivo', partidas: [{ sku: 'DD-1120', talla: 24, pares: 1 }], idOperacion: uuid() } });
  await page.request.post('/api/v1/ventas', { data: { sucursalId: SUC['Don David'], formaPago: 'Efectivo', partidas: [{ sku: 'DD-1045', talla: 25, pares: 1 }], idOperacion: uuid() } });
  await page.context().clearCookies();
  await entrar(page, srv, 'encargado');
  const csv = await (await page.request.get('/api/v1/informes/reporte.csv?periodo=30')).text();
  expect(csv).toContain('Don David');
  expect(csv).not.toContain('Her-Vaz');
  await page.goto('/panel/informes');
  await expect(page.locator('main')).not.toContainText('Her-Vaz');
});
