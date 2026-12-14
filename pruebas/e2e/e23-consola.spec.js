// Escenario 23 (§15): recorrer todas las pantallas con cada rol: ningún error en la consola del navegador.
// Se ignoran solo los "Failed to load resource" de respuestas 4xx esperadas (D-26: p. ej. la página 403/404 misma).
import { test, expect, servidorPorArchivo, esCodigoEsperado } from './soporte/comun.js';
import { RECORRIDO, sembrarDatos, sesionDeRol, esperarPagina } from './soporte/pantallas.js';

const srv = servidorPorArchivo();
test.beforeAll(async ({ browser }, info) => {
  // el beforeAll de servidorPorArchivo (registrado antes) ya arrancó el servidor
  await sembrarDatos(browser, srv, info);
});

for (const rol of ['anonimo', 'cliente', 'admin', 'encargado', 'vendedor']) {
  test(`E23 · ${rol}: todas sus pantallas sin errores en consola`, async ({ page }) => {
    const errores = [];
    const fallidas = [];
    page.on('console', (m) => {
      if (m.type() === 'error') errores.push({ url: page.url(), texto: m.text() });
    });
    page.on('pageerror', (e) => errores.push({ url: page.url(), texto: `pageerror: ${e.message}` }));
    page.on('requestfailed', (r) => fallidas.push(`${r.url()} → ${r.failure()?.errorText}`));
    await sesionDeRol(page, srv, rol);
    for (const [, ruta] of RECORRIDO[rol]) {
      await page.goto(ruta);
      await esperarPagina(page);
      await page.waitForTimeout(300);
    }
    const reales = errores.filter((e) => !esCodigoEsperado(e.texto));
    const resumen = reales.map((e) => `${new URL(e.url).pathname}: ${e.texto}`);
    if (resumen.length) {
      test.info().annotations.push({ type: 'errores-consola', description: resumen.join('\n') });
      test.info().annotations.push({ type: 'peticiones-fallidas', description: [...new Set(fallidas)].join('\n') });
    }
    expect(resumen).toEqual([]);
  });
}
