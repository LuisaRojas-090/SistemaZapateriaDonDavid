// Recorrido visual: captura cada pantalla con cada rol en los dos tamaños (escritorio 1280×800 y celular 375×812)
// en docs/qa/capturas/<rol>/<pantalla>-<proyecto>.png, y revisa en cada una: fuentes Montserrat y Material Symbols
// cargadas (los íconos se dibujan como glifo, no como texto), sin desplazamiento horizontal y con un solo <h1>.
// También estados de carga/vacío/error de §13.4 forzados con page.route.
import { test, expect, servidorPorArchivo, capturar, desbordeHorizontal } from './soporte/comun.js';
import { RECORRIDO, sembrarDatos, sesionDeRol, esperarPagina } from './soporte/pantallas.js';

const srv = servidorPorArchivo();
test.beforeAll(async ({ browser }, info) => {
  await sembrarDatos(browser, srv, info);
});

/** Íconos cuyo ancho delata que la ligadura no se aplicó (se ve el nombre como texto). */
async function iconosRotos(page) {
  return page.evaluate(() =>
    [...document.querySelectorAll('.material-symbols-rounded')]
      .filter((e) => e.offsetParent && e.textContent.trim().length > 2)
      .filter((e) => e.getBoundingClientRect().width > parseFloat(getComputedStyle(e).fontSize) * 1.6)
      .map((e) => e.textContent.trim()),
  );
}

async function revisarFuentes(page) {
  return page.evaluate(async () => {
    await document.fonts.ready;
    const familias = new Set([...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/"/g, '')));
    return { montserrat: familias.has('Montserrat'), material: familias.has('Material Symbols Rounded') };
  });
}

for (const rol of Object.keys(RECORRIDO)) {
  test(`Visual · ${rol}: capturas y revisión de fuentes/íconos`, async ({ page }, info) => {
    await sesionDeRol(page, srv, rol);
    const hallazgos = [];
    for (const [nombre, ruta] of RECORRIDO[rol]) {
      await page.goto(ruta);
      await esperarPagina(page);
      await capturar(page, info, nombre, { carpeta: rol, fullPage: true });
      const f = await revisarFuentes(page);
      if (!f.montserrat) hallazgos.push(`${ruta}: Montserrat no cargó`);
      if (!f.material) hallazgos.push(`${ruta}: Material Symbols no cargó`);
      const rotos = await iconosRotos(page);
      if (rotos.length) hallazgos.push(`${ruta}: ${rotos.length} íconos como texto (${[...new Set(rotos)].slice(0, 4).join(', ')}…)`);
      const d = await desbordeHorizontal(page);
      if (d > 0) hallazgos.push(`${ruta}: desborde horizontal ${d}px`);
      const h1 = await page.locator('h1').count();
      if (h1 !== 1) hallazgos.push(`${ruta}: ${h1} elementos h1`);
    }
    if (hallazgos.length) test.info().annotations.push({ type: 'hallazgos-visuales', description: hallazgos.join('\n') });
    expect(hallazgos).toEqual([]);
  });
}

test('Visual · menú del panel abierto en celular y panel de filtros del catálogo', async ({ page }, info) => {
  test.skip(info.project.name !== 'celular', 'solo celular');
  await sesionDeRol(page, srv, 'admin');
  await page.goto('/panel/apartados');
  await esperarPagina(page);
  await page.getByRole('button', { name: 'Menú' }).click();
  await page.waitForTimeout(400);
  await capturar(page, info, 'menu-abierto', { carpeta: 'admin' });
  await page.keyboard.press('Escape');
  await page.goto('/catalogo');
  await esperarPagina(page);
  await page.locator('[data-dd-boton-filtros]').click();
  await page.waitForTimeout(400);
  await capturar(page, info, 'catalogo-filtros-abiertos', { carpeta: 'anonimo' });
});

test('Visual · estados de §13.4: cargando, vacío y error (API 500 forzada)', async ({ page }, info) => {
  await sesionDeRol(page, srv, 'admin');
  // Las peticiones del panel pasan por el Service Worker: se interceptan a nivel contexto (page.route no las ve).
  const ctx = page.context();
  await test.step('error: la API de apartados responde 500', async () => {
    await ctx.route('**/api/v1/apartados?**', (r) => r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { tipo: 'interno', mensaje: 'Ocurrió un error. Intenta de nuevo.' } }) }));
    await ctx.route('**/api/v1/apartados', (r) => r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { tipo: 'interno', mensaje: 'Ocurrió un error. Intenta de nuevo.' } }) }));
    await page.goto('/panel/apartados');
    await page.getByRole('button', { name: 'Filtrar' }).click();
    await expect(page.getByText(/Ocurrió un error|No se pudo/).first()).toBeVisible();
    await capturar(page, info, 'apartados-error', { carpeta: 'estados' });
    await ctx.unroute('**/api/v1/apartados?**');
    await ctx.unroute('**/api/v1/apartados');
  });
  await test.step('cargando: respuesta retenida 2 s', async () => {
    await ctx.route('**/api/v1/movimientos**', async (r) => {
      await new Promise((res) => setTimeout(res, 2000));
      await r.continue();
    });
    await page.goto('/panel/movimientos');
    await page.getByRole('button', { name: 'Filtrar' }).click();
    await page.waitForTimeout(300);
    await capturar(page, info, 'movimientos-cargando', { carpeta: 'estados' });
    await page.waitForTimeout(2200);
    await ctx.unroute('**/api/v1/movimientos**');
  });
  await test.step('vacío: búsqueda sin resultados en inventario y catálogo', async () => {
    await page.goto('/panel/inventario');
    await page.getByLabel('Buscar por SKU, nombre o marca').fill('zzz-nada');
    await page.waitForTimeout(600);
    await capturar(page, info, 'inventario-vacio', { carpeta: 'estados' });
    await page.goto('/catalogo?buscar=zzz-nada');
    await esperarPagina(page);
    await expect(page.getByRole('button', { name: 'Limpiar filtros' }).or(page.getByRole('link', { name: 'Limpiar filtros' })).first()).toBeVisible();
    await capturar(page, info, 'catalogo-vacio', { carpeta: 'estados' });
  });
});
