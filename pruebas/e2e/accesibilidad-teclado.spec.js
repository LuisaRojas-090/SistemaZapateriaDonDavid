// Revisión de accesibilidad (§13.5) sin herramientas externas (axe/Lighthouse requieren aprobación del orquestador):
// enlace "Saltar al contenido", foco visible con Tab, Esc en modales devuelve el foco, campos con etiqueta,
// botones de ícono con nombre accesible y contraste AA calculado sobre el texto visible.
import { test, expect, servidorPorArchivo } from './soporte/comun.js';
import { RECORRIDO, sembrarDatos, sesionDeRol, esperarPagina } from './soporte/pantallas.js';

const srv = servidorPorArchivo();
test.beforeAll(async ({ browser }, info) => {
  await sembrarDatos(browser, srv, info);
});

/** Elementos de formulario sin nombre accesible y botones/enlaces sin nombre. */
async function sinNombre(page) {
  return page.evaluate(() => {
    const visibles = (sel) => [...document.querySelectorAll(sel)].filter((e) => e.offsetParent || e.getClientRects().length);
    const nombre = (e) => {
      if (e.getAttribute('aria-label')?.trim()) return true;
      const ids = e.getAttribute('aria-labelledby');
      if (ids && ids.split(/\s+/).some((id) => document.getElementById(id)?.textContent.trim())) return true;
      if (e.labels && [...e.labels].some((l) => l.textContent.trim())) return true;
      if (e.getAttribute('title')?.trim()) return true;
      return false;
    };
    const faltan = [];
    for (const e of visibles('input:not([type=hidden]), select, textarea')) if (!nombre(e)) faltan.push(`${e.tagName.toLowerCase()}[name=${e.name}]`);
    for (const e of visibles('button, a[href]')) {
      const texto = [...e.childNodes].map((n) => (n.nodeType === 3 ? n.textContent : n.getAttribute?.('aria-hidden') === 'true' ? '' : n.textContent)).join('').trim();
      const alt = [...e.querySelectorAll('img[alt]')].some((i) => i.alt.trim());
      if (!texto && !alt && !nombre(e)) faltan.push(`${e.tagName.toLowerCase()}.${[...e.classList].slice(0, 2).join('.')}`);
    }
    return faltan;
  });
}

/** Textos visibles con contraste menor a 4.5:1 (3:1 si es texto grande). */
async function contrasteBajo(page) {
  return page.evaluate(() => {
    const rgb = (c) => (c.match(/[\d.]+/g) || []).map(Number);
    const lum = ([r, g, b]) => {
      const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const fondo = (e) => {
      for (let n = e; n; n = n.parentElement) {
        const s = getComputedStyle(n);
        if (s.backgroundImage !== 'none') return null; // degradados/imágenes: no se calcula
        const c = rgb(s.backgroundColor);
        if (c.length >= 3 && (c[3] === undefined || c[3] >= 0.95)) return c.slice(0, 3);
      }
      return [255, 255, 255];
    };
    const malos = [];
    const vistos = new Set();
    const caminante = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (caminante.nextNode()) {
      const t = caminante.currentNode;
      const e = t.parentElement;
      if (!t.textContent.trim() || !e || vistos.has(e)) continue;
      vistos.add(e);
      if (!e.offsetParent || e.closest('[aria-hidden="true"], .material-symbols-rounded, .dd-visualmente-oculto, [disabled], option')) continue;
      const s = getComputedStyle(e);
      if (s.visibility === 'hidden' || parseFloat(s.opacity) < 0.5) continue;
      const bg = fondo(e);
      if (!bg) continue;
      const fg = rgb(s.color);
      const [a, b] = [lum(fg.slice(0, 3)), lum(bg)].sort((x, y) => y - x);
      const razon = (a + 0.05) / (b + 0.05);
      const tam = parseFloat(s.fontSize);
      const grande = tam >= 24 || (tam >= 18.66 && parseInt(s.fontWeight, 10) >= 700);
      if (razon < (grande ? 3 : 4.5)) malos.push(`"${t.textContent.trim().slice(0, 30)}" ${razon.toFixed(2)}:1 (${s.color} sobre rgb(${bg.join(',')}))`);
    }
    return malos;
  });
}

for (const rol of Object.keys(RECORRIDO)) {
  test(`A11y · ${rol}: etiquetas, nombres de botones y contraste AA`, async ({ page }) => {
    await sesionDeRol(page, srv, rol);
    const hallazgos = [];
    for (const [, ruta] of RECORRIDO[rol]) {
      await page.goto(ruta);
      await esperarPagina(page);
      for (const f of await sinNombre(page)) hallazgos.push(`${ruta}: sin nombre accesible: ${f}`);
      for (const c of await contrasteBajo(page)) hallazgos.push(`${ruta}: contraste ${c}`);
      expect(await page.locator('html').getAttribute('lang'), ruta).toMatch(/^es(-MX)?$/);
    }
    if (hallazgos.length) test.info().annotations.push({ type: 'hallazgos-a11y', description: hallazgos.join('\n') });
    expect(hallazgos).toEqual([]);
  });
}

test('A11y · "Saltar al contenido" es lo primero con Tab, se ve al enfocarse y lleva a <main>', async ({ page }, info) => {
  test.skip(info.project.name === 'celular', 'teclado físico: escritorio');
  const fallas = [];
  const revisar = async (ruta) => {
    await page.goto(ruta);
    await esperarPagina(page);
    // /iniciar-sesion enfoca "Usuario" al cargar (autofocus correcto): se parte del inicio del documento
    await page.evaluate(() => {
      document.body.tabIndex = -1;
      document.body.focus();
      document.body.removeAttribute('tabindex');
    });
    await page.keyboard.press('Tab');
    const enlace = page.getByRole('link', { name: 'Saltar al contenido' });
    if (!(await enlace.evaluate((e) => e === document.activeElement).catch(() => false))) return fallas.push(`${ruta}: no es el primer elemento con Tab`);
    const caja = await enlace.boundingBox();
    if (!caja || caja.width < 20 || caja.height < 10) fallas.push(`${ruta}: con foco mide ${caja ? `${caja.width}×${caja.height}` : '0'} px (no se ve)`);
    await page.keyboard.press('Enter');
    if (!(await page.evaluate(() => location.hash === '#contenido' && document.getElementById('contenido') !== null))) fallas.push(`${ruta}: no lleva a #contenido`);
  };
  for (const ruta of ['/', '/catalogo', '/producto/DD-1110', '/iniciar-sesion', '/crear-cuenta', '/no-existe']) await revisar(ruta);
  await sesionDeRol(page, srv, 'admin');
  for (const ruta of ['/panel/inventario', '/cambiar-contrasena']) await revisar(ruta);
  if (fallas.length) test.info().annotations.push({ type: 'saltar-contenido', description: fallas.join('\n') });
  expect(fallas).toEqual([]);
});

test('A11y · foco visible en cada elemento alcanzable con Tab (primeros 25)', async ({ page }, info) => {
  test.skip(info.project.name === 'celular', 'teclado físico: escritorio');
  const sinFoco = [];
  for (const [rol, ruta] of [['anonimo', '/catalogo'], ['anonimo', '/iniciar-sesion'], ['admin', '/panel/inventario'], ['admin', '/panel/punto-de-venta']]) {
    await sesionDeRol(page, srv, rol);
    await page.goto(ruta);
    await esperarPagina(page);
    for (let i = 0; i < 25; i++) {
      await page.keyboard.press('Tab');
      const r = await page.evaluate(() => {
        const e = document.activeElement;
        if (!e || e === document.body) return null;
        const s = getComputedStyle(e);
        const visible = (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 1) || (s.boxShadow && s.boxShadow !== 'none');
        return { visible, que: `${e.tagName.toLowerCase()} "${(e.getAttribute('aria-label') || e.textContent || e.name || '').trim().slice(0, 25)}"` };
      });
      if (r && !r.visible) sinFoco.push(`${ruta}: ${r.que}`);
    }
  }
  expect([...new Set(sinFoco)]).toEqual([]);
});

test('A11y · modales: Esc cierra y el foco vuelve al botón que los abrió', async ({ page }, info) => {
  test.skip(info.project.name === 'celular', 'teclado físico: escritorio');
  await sesionDeRol(page, srv, 'admin');
  await test.step('K2 "Agregar producto"', async () => {
    await page.goto('/panel/inventario');
    const boton = page.getByRole('button', { name: 'Agregar producto' });
    await boton.focus();
    await page.keyboard.press('Enter');
    const modal = page.locator('#dd-modal-producto');
    await expect(modal).toBeVisible();
    expect(await page.evaluate(() => document.activeElement?.closest('#dd-modal-producto') !== null)).toBe(true);
    await page.keyboard.press('Escape');
    await expect(modal).toBeHidden();
    await expect(boton).toBeFocused();
  });
  await test.step('K4 "Extender plazo" (confirmación)', async () => {
    await page.goto('/panel/apartados');
    const boton = page.locator('[data-dd-apartado="AP-000002"]').getByRole('button', { name: 'Extender plazo' });
    await boton.focus();
    await page.keyboard.press('Enter');
    const dialogo = page.locator('dialog[open]').last();
    await expect(dialogo).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialogo).toBeHidden();
    await expect(boton).toBeFocused();
  });
  await test.step('K9 confirmación "Desactivar"', async () => {
    await page.goto('/panel/sucursales');
    const boton = page.getByRole('button', { name: 'Desactivar El Inge' });
    await boton.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('dialog[open]').last()).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    await expect(boton).toBeFocused();
  });
  await test.step('panel: menú (a 768 px) se cierra con Esc', async () => {
    await page.setViewportSize({ width: 768, height: 900 });
    await page.goto('/panel/apartados');
    const menu = page.getByRole('button', { name: 'Menú' });
    await menu.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('navigation', { name: 'Pantallas del panel' }).getByRole('link', { name: 'Inventario' }).last()).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(menu).toBeFocused();
  });
});

test('A11y · errores de formulario: aria-invalid, aria-describedby y foco al primer error', async ({ page }, info) => {
  test.skip(info.project.name === 'celular', 'teclado físico: escritorio');
  await page.goto('/crear-cuenta');
  await page.getByRole('button', { name: 'Crear cuenta' }).click();
  const primero = page.locator('[aria-invalid="true"]').first();
  await expect(primero).toBeFocused();
  const descrito = await primero.getAttribute('aria-describedby');
  expect(descrito).toBeTruthy();
  for (const id of descrito.split(/\s+/)) await expect(page.locator(`[id="${id}"]`)).toBeAttached();
});
