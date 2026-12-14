// Escenario 21 (§15, §13.5): botón de accesibilidad: 90–130 %, restablecer, se conserva al cambiar de página,
// Esc cierra y devuelve el foco. Se revisa en los tres layouts (público, simple y panel).
import { test, expect, servidorPorArchivo, entrar } from './soporte/comun.js';

const srv = servidorPorArchivo();
const tamano = (page) => page.evaluate(() => getComputedStyle(document.documentElement).fontSize);

async function abrir(page) {
  const boton = page.locator('[data-dd-accesibilidad-boton]:visible').first();
  await boton.click();
  const panel = page.locator('[data-dd-accesibilidad-panel]:visible').first();
  await expect(panel).toBeVisible();
  await expect(panel).toContainText('El tamaño elegido se guarda y se aplica en todas las pantallas.');
  return { boton, panel };
}

test('E21 · 90–130 %, límites deshabilitados, se conserva entre páginas y layouts, Esc devuelve el foco', async ({ page }) => {
  await page.goto('/');
  for (const ruta of ['/', '/catalogo', '/iniciar-sesion']) {
    await page.goto(ruta);
    await expect(page.locator('[data-dd-accesibilidad-boton]'), `un solo botón en ${ruta}`).toHaveCount(1);
  }
  await page.goto('/');
  const { boton, panel } = await abrir(page);
  const aumentar = panel.getByRole('button', { name: 'Aumentar tamaño del texto' });
  const reducir = panel.getByRole('button', { name: 'Reducir tamaño del texto' });
  const porcentaje = panel.locator('[data-dd-accesibilidad="porcentaje"]');
  await expect(porcentaje).toHaveText('100%');
  for (const esperado of ['110%', '120%', '130%']) {
    await aumentar.click();
    await expect(porcentaje).toHaveText(esperado);
  }
  await expect(aumentar).toBeDisabled();
  expect(await tamano(page)).toBe('20.8px'); // 130 % de 16 px
  expect(await page.evaluate(() => localStorage.getItem('dd.tamanoTexto'))).toBe('130');

  await test.step('Esc cierra y devuelve el foco al botón', async () => {
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
    await expect(boton).toBeFocused();
  });

  await test.step('se conserva al cambiar de página y de layout (público → simple → panel)', async () => {
    await page.goto('/catalogo');
    expect(await tamano(page)).toBe('20.8px');
    await page.goto('/iniciar-sesion');
    expect(await tamano(page)).toBe('20.8px');
    await entrar(page, srv, 'admin');
    await page.goto('/panel/informes');
    expect(await tamano(page)).toBe('20.8px');
  });

  await test.step('reducir hasta 90 % (límite) y "Restablecer (100%)"', async () => {
    const { panel: p } = await abrir(page);
    const red = p.getByRole('button', { name: 'Reducir tamaño del texto' });
    for (let i = 0; i < 4; i++) await red.click();
    await expect(p.locator('[data-dd-accesibilidad="porcentaje"]')).toHaveText('90%');
    await expect(red).toBeDisabled();
    expect(await tamano(page)).toBe('14.4px');
    await p.getByRole('button', { name: 'Restablecer (100%)' }).click();
    await expect(p.locator('[data-dd-accesibilidad="porcentaje"]')).toHaveText('100%');
    expect(await tamano(page)).toBe('16px');
    await page.keyboard.press('Escape');
  });

  await test.step('la X también cierra; tocar fuera también', async () => {
    const { panel: p } = await abrir(page);
    await p.getByRole('button', { name: 'Cerrar' }).click();
    await expect(p).toBeHidden();
    const { panel: p2 } = await abrir(page);
    const { height } = page.viewportSize();
    await page.mouse.click(8, height - 8); // fuera del panel (en celular ocupa el ancho bajo la barra)
    await expect(p2).toBeHidden();
  });
});

test('E21 · se aplica antes de pintar (sin parpadeo): el tamaño ya está en el primer cuadro', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('dd.tamanoTexto', '120'));
  await page.goto('/catalogo', { waitUntil: 'commit' });
  await page.waitForSelector('main', { state: 'attached' });
  expect(await tamano(page)).toBe('19.2px');
});
