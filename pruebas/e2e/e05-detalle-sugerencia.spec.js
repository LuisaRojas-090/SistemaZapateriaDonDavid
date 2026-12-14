// Escenario 5 (§15): en DD-1110 con sucursal El Inge, elegir talla 30 muestra la sugerencia "Her-Vaz"; tocarla cambia
// la sucursal y el botón dice "Apartar talla 30 en Her-Vaz". También P3 (§8.1): URL sin recargar, tallas tachadas, 404.
import { test, expect, servidorPorArchivo } from './soporte/comun.js';

servidorPorArchivo();

test('E05 · DD-1110 en El Inge, talla 30 → sugiere Her-Vaz; al tocarla cambia sucursal y botón', async ({ page }) => {
  await page.goto('/producto/DD-1110?suc=El%20Inge');
  const paso1 = page.getByRole('group', { name: /Paso 1/ });
  await expect(paso1.getByRole('radio', { name: /^El Inge/ })).toBeChecked();
  await expect(page.getByRole('group', { name: 'Paso 2: Talla (MX) en El Inge' })).toBeVisible();

  await page.getByRole('group', { name: /Paso 2/ }).getByRole('button', { name: '30', exact: true }).click();
  await expect(page.getByText('La talla 30 sí está en otra sucursal:')).toBeVisible();
  await expect(page.getByText('Talla 30 agotada en El Inge')).toBeVisible();
  expect(new URL(page.url()).searchParams.get('talla')).toBe('30');

  const sugerencia = page.getByRole('link', { name: 'Her-Vaz', exact: true }).or(page.getByRole('button', { name: 'Her-Vaz', exact: true }));
  await sugerencia.first().click();
  await expect(paso1.getByRole('radio', { name: /^Her-Vaz/ })).toBeChecked();
  const apartar = page.getByRole('link', { name: 'Apartar talla 30 en Her-Vaz' });
  await expect(apartar).toBeVisible();
  const href = await apartar.getAttribute('href');
  expect(href).toMatch(/^\/apartar\/DD-1110\?/);
  const q = new URL(href, 'http://x').searchParams;
  expect(q.get('talla')).toBe('30');
  expect(q.get('suc')).toBeTruthy();
  await expect(page.getByText('Anticipo 15%: $195')).toBeVisible();
  expect(new URL(page.url()).searchParams.get('suc')).toBe('Her-Vaz');
});

test('E05 · P3: tallas sin existencia tachadas pero seleccionables; modelo agotado; SKU inexistente → 404', async ({ page }) => {
  await page.goto('/producto/DD-1110?suc=Don%20David');
  const t25 = page.getByRole('group', { name: /Paso 2/ }).getByRole('button', { name: '25', exact: true });
  await expect(t25).toBeEnabled();
  await expect(page.getByText('Las tallas tachadas no hay en la sucursal elegida.')).toBeVisible();

  await page.goto('/producto/DD-1130');
  await expect(page.getByText('Modelo agotado').first()).toBeVisible();

  const r = await page.goto('/producto/NO-EXISTE');
  expect(r.status()).toBe(404);
  await expect(page.getByText('Modelo no encontrado.')).toBeVisible();
});
