// Escenario 22 (§15, §13.4): todas las pantallas en 360, 768, 1280 y 1440 px sin desplazamiento horizontal y con
// el comportamiento indicado; texto al 130 % en 360 y 1280 px. Se ejecuta una vez (proyecto escritorio): fija sus
// propios anchos de ventana. En el proyecto celular se repite la revisión a 375 px (su tamaño).
import { test, expect, servidorPorArchivo, desbordeHorizontal } from './soporte/comun.js';
import { RECORRIDO, sembrarDatos, sesionDeRol, esperarPagina } from './soporte/pantallas.js';

const srv = servidorPorArchivo();
const ROLES = ['anonimo', 'cliente', 'admin', 'encargado', 'vendedor'];

test.describe.configure({ mode: 'serial' });
test.beforeAll(async ({ browser }, info) => {
  // el beforeAll de servidorPorArchivo (registrado antes) ya arrancó el servidor
  await sembrarDatos(browser, srv, info);
});

async function revisarAnchos(page, anchos, rol, porcentaje = 100) {
  const fallas = [];
  for (const ancho of anchos) {
    await page.setViewportSize({ width: ancho, height: ancho < 768 ? 780 : 900 });
    for (const [nombre, ruta] of RECORRIDO[rol]) {
      await page.goto(ruta);
      await esperarPagina(page);
      const d = await desbordeHorizontal(page);
      if (d > 0) fallas.push(`${rol} ${nombre} ${ancho}px ${porcentaje}%: desborda ${d}px`);
    }
  }
  return fallas;
}

for (const rol of ROLES) {
  test(`E22 · ${rol}: sin desplazamiento horizontal`, async ({ page }, info) => {
    await sesionDeRol(page, srv, rol);
    const anchos = info.project.name === 'celular' ? [375] : [360, 768, 1280, 1440];
    const fallas = await revisarAnchos(page, anchos, rol);
    expect(fallas).toEqual([]);
  });
}

test('E22 · texto al 130 % en 360 y 1280 px sin desplazamiento horizontal', async ({ page }, info) => {
  test.skip(info.project.name === 'celular', 'cubre 360 px en el proyecto escritorio');
  await page.addInitScript(() => localStorage.setItem('dd.tamanoTexto', '130'));
  const fallas = [];
  for (const rol of ROLES) {
    await sesionDeRol(page, srv, rol);
    fallas.push(...(await revisarAnchos(page, [360, 1280], rol, 130)));
  }
  expect(fallas).toEqual([]);
});

test('E22 · panel: "Menú" debajo de 1280 px y enlaces en la barra a partir de 1280 px (§13.4)', async ({ page }, info) => {
  test.skip(info.project.name === 'celular', 'anchos fijos');
  await sesionDeRol(page, srv, 'admin');
  const menu = page.getByRole('button', { name: 'Menú' });
  const barra = page.locator('header nav[aria-label="Pantallas del panel"]');
  for (const ancho of [360, 768]) {
    await page.setViewportSize({ width: ancho, height: 900 });
    await page.goto('/panel/apartados');
    await esperarPagina(page);
    await expect(menu, `${ancho}px`).toBeVisible();
  }
  const resultado = {};
  for (const ancho of [1280, 1440]) {
    await page.setViewportSize({ width: ancho, height: 900 });
    await page.goto('/panel/apartados');
    await esperarPagina(page);
    resultado[ancho] = { menu: await menu.isVisible(), enlaces: await barra.first().isVisible().catch(() => false) };
  }
  // Admin tiene 9 pantallas: §13.4 pide enlaces en la barra desde 1280 px
  expect(resultado[1440]).toEqual({ menu: false, enlaces: true });
  expect(resultado[1280], 'admin a 1280 px').toEqual({ menu: false, enlaces: true });
});

test('E22 · tablas → tarjetas debajo de 768 px; catálogo 1/2/3–4 columnas; filtros en panel lateral', async ({ page }, info) => {
  test.skip(info.project.name === 'celular', 'anchos fijos');
  await sesionDeRol(page, srv, 'admin');
  for (const [ancho, tabla] of [[360, false], [768, true], [1280, true]]) {
    await page.setViewportSize({ width: ancho, height: 900 });
    for (const ruta of ['/panel/inventario']) { // K2 es la única pantalla con tabla (K6 es lista)
      await page.goto(ruta);
      await esperarPagina(page);
      // Debajo de 768 px la tabla se reestiliza como tarjetas: el encabezado de columnas desaparece
      // y cada fila ocupa el ancho completo con su etiqueta por celda.
      const encabezado = page.locator('main table thead').first();
      if (tabla) {
        await expect(encabezado, `${ruta} ${ancho}px encabezado de tabla`).toBeVisible();
        expect(await page.locator('main table tbody td').first().evaluate((td) => getComputedStyle(td).display)).toBe('table-cell');
      }
      else if ((await page.locator('main table tbody td:visible').count()) > 0) {
        // (si no hay <table> visible la pantalla ya usa una lista de tarjetas propia)
        const display = await page.locator('main table tbody td:visible').first().evaluate((td) => getComputedStyle(td).display);
        expect(display, `${ruta} ${ancho}px celdas apiladas`).not.toBe('table-cell');
        const fila = await page.locator('main table tbody tr').first().boundingBox();
        expect(fila.width, `${ruta} ${ancho}px fila como tarjeta`).toBeGreaterThan(ancho * 0.8);
      }
    }
  }
  const columnas = async () =>
    page.evaluate(() => {
      const tarjetas = [...document.querySelectorAll('main article')].filter((a) => a.offsetParent);
      const top = tarjetas[0]?.getBoundingClientRect().top;
      return tarjetas.filter((a) => Math.abs(a.getBoundingClientRect().top - top) < 2).length;
    });
  for (const [ancho, min, max] of [[360, 1, 1], [768, 2, 2], [1280, 3, 4], [1440, 3, 4]]) {
    await page.setViewportSize({ width: ancho, height: 900 });
    await page.goto('/catalogo');
    await esperarPagina(page);
    const c = await columnas();
    expect(c, `catálogo ${ancho}px`).toBeGreaterThanOrEqual(min);
    expect(c, `catálogo ${ancho}px`).toBeLessThanOrEqual(max);
    if (ancho < 992) await expect(page.locator('[data-dd-boton-filtros]')).toBeVisible();
  }
});

// Defecto D-008 abierto: a partir de 1536 px (fin de la compactación de 1280–1535 px) la barra vuelve a "Menú" para
// admin (≈1536–1759 px) y encargado (1536 px). §13.4: enlaces en la barra desde 1280 px. Quitar test.fail al verificarlo.
test('E22 · D-008 · enlaces en la barra también de 1536 a 1760 px (admin y encargado)', async ({ page }, info) => {
  test.skip(info.project.name === 'celular', 'anchos fijos');
  test.fail(true, 'D-008 abierto: la barra pasa a "Menú" desde 1536 px');
  const menu = page.getByRole('button', { name: 'Menú' });
  const barra = page.locator('header nav[aria-label="Pantallas del panel"]').first();
  const fallas = [];
  for (const rol of ['admin', 'encargado']) {
    await page.context().clearCookies();
    await sesionDeRol(page, srv, rol);
    for (const ancho of [1536, 1600, 1680, 1760]) {
      await page.setViewportSize({ width: ancho, height: 900 });
      await page.goto('/panel/apartados');
      await esperarPagina(page);
      await page.evaluate(() => document.fonts.ready);
      const r = { menu: await menu.isVisible(), enlaces: await barra.isVisible().catch(() => false) };
      if (r.menu || !r.enlaces) fallas.push(`${rol} a ${ancho} px`);
    }
  }
  expect(fallas, 'anchos con "Menú" en lugar de enlaces').toEqual([]);
});
