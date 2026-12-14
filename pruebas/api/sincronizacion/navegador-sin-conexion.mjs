// Prueba en navegador SIN CONEXIÓN (agente 13, escenario 19). No la corre `npm test` (necesita Chrome):
//   node pruebas/api/sincronizacion/navegador-sin-conexion.mjs [--capturas]
// Levanta la app real (semilla en memoria) en http://localhost:<puerto> (contexto seguro para el Service Worker) y con
// Playwright (Chrome del sistema) hace: vendedor abre el punto de venta → context.setOffline(true) → recarga (página
// desde el SW) → vende (V-PEND-1, descuento optimista) → otra caja agota una talla y el vendedor la vende también
// (V-PEND-2) → indicador "Sin conexión · 2" y cola → vuelve la red → sincroniza: V-PEND-1 recibe folio definitivo y
// V-PEND-2 queda "Con conflicto" → reenvío del mismo lote no duplica → Descartar. Además: apartados sin conexión
// (confirmar se encola y se aplica), página "Sin conexión" de una pantalla nunca abierta, y el sitio público fuera
// del Service Worker.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { crearAppDePrueba } from './_app.js';
import { solicitarApartado } from '../../../src/aplicacion/casos-uso/apartados/index.js';
import { crearContexto } from '../../../src/aplicacion/comun/contexto.js';

const CAPTURAS = process.argv.includes('--capturas');
const DIR_CAPTURAS = fileURLToPath(new URL('../../../docs/reportes/capturas/frontend-13/', import.meta.url));
const EL_INGE = 2;
const resultados = [];
const paso = async (nombre, fn) => {
  try {
    await fn();
    resultados.push(['ok', nombre]);
    console.log(`  ✔ ${nombre}`);
  } catch (error) {
    resultados.push(['falla', nombre, error]);
    console.log(`  ✖ ${nombre}\n    ${error.message.split('\n').join('\n    ')}`);
    throw error;
  }
};

const ctx = await crearAppDePrueba();
const { contenedor } = ctx;
const servidor = await new Promise((resolver) => {
  const s = ctx.app.listen(0, 'localhost', () => resolver(s));
});
const BASE = `http://localhost:${servidor.address().port}`;
const navegador = await chromium.launch({ channel: 'chrome', headless: true });
const erroresConsola = [];

async function capturar(page, nombre) {
  if (!CAPTURAS) return;
  fs.mkdirSync(DIR_CAPTURAS, { recursive: true });
  await page.waitForTimeout(450); // animación de entrada de modales y toasts (300 ms)
  await page.screenshot({ path: path.join(DIR_CAPTURAS, `${nombre}.png`), fullPage: false });
}

async function entrar(page, usuario) {
  await page.goto(`${BASE}/iniciar-sesion`);
  await page.fill('input[name="usuario"]', usuario);
  await page.fill('input[name="contrasena"]', 'semilla');
  await Promise.all([page.waitForURL(/\/panel\//), page.click('form [type="submit"]')]);
}

/** Espera a que el SW controle la página y la tenga guardada. */
async function esperarCopia(page, ruta) {
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), null, { timeout: 10000 }).catch(async () => {
    await page.reload();
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), null, { timeout: 10000 });
  });
  await page.waitForFunction(
    async (r) => {
      const nombres = await caches.keys();
      for (const n of nombres) if (await (await caches.open(n)).match(location.origin + r)) return true;
      return false;
    },
    ruta,
    { timeout: 10000 },
  );
}

const texto = (page, sel) => page.locator(sel).innerText();

/** Estado de las fuentes de la página (D-42, C-2): Material Symbols lista para dibujar y Montserrat cargada. */
async function fuentes(page) {
  return page.evaluate(async () => {
    await document.fonts.ready;
    const cargadas = [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/"/g, ''));
    return {
      controlada: Boolean(navigator.serviceWorker.controller),
      material: document.fonts.check('24px "Material Symbols Rounded"') && cargadas.includes('Material Symbols Rounded'),
      montserrat: cargadas.includes('Montserrat'),
    };
  });
}
const ES_FUENTE = /^https:\/\/fonts\.(googleapis|gstatic)\.com\//;
const existencia = async (sku, talla) => (await contenedor.repos.existencias.obtener(sku, EL_INGE, talla))?.pares ?? 0;

try {
  for (const ancho of [1280, 360]) {
    console.log(`\nVentana ${ancho} px`);
    const contexto = await navegador.newContext({ viewport: { width: ancho, height: ancho === 360 ? 780 : 900 } });
    const page = await contexto.newPage();
    page.on('console', (m) => {
      if (m.type() === 'error' && !/ERR_INTERNET_DISCONNECTED|Failed to load resource/.test(m.text())) erroresConsola.push(`[${ancho}] ${m.text()}`);
    });
    page.on('pageerror', (e) => erroresConsola.push(`[${ancho}] ${e.message}`));
    const fuentesFallidas = [];
    page.on('requestfailed', (r) => {
      if (ES_FUENTE.test(r.url())) fuentesFallidas.push(`${r.url()} → ${r.failure()?.errorText}`);
    });
    const sufijo = `-${ancho}`;
    const ventasAntes = (await contenedor.repos.ventas.listar({})).length;
    await contenedor.repos.existencias.fijar('DD-1045', EL_INGE, 26, 3); // la pasada anterior la dejó en 0

    await paso('vendedor abre el punto de venta con red; el SW lo controla y guarda la página', async () => {
      await entrar(page, 'vendedor');
      await page.goto(`${BASE}/panel/punto-de-venta`);
      await esperarCopia(page, '/panel/punto-de-venta');
      assert.equal(await page.locator('[data-dd-sinc-boton]').isHidden(), true, 'con red y sin pendientes el indicador no se ve');
    });

    await paso('con red y página controlada por el SW: Montserrat y Material Symbols cargan y nada falla hacia Google Fonts (D-42)', async () => {
      fuentesFallidas.length = 0;
      await page.reload();
      await page.locator('h1', { hasText: 'Punto de venta' }).waitFor();
      const f = await fuentes(page);
      assert.equal(f.controlada, true, 'la página debe estar controlada por el SW');
      assert.equal(f.material, true, 'Material Symbols Rounded debe estar cargada');
      assert.equal(f.montserrat, true, 'Montserrat debe estar entre las fuentes cargadas');
      assert.deepEqual(fuentesFallidas, [], 'sin peticiones fallidas a fonts.googleapis.com ni fonts.gstatic.com');
      // La precarga de FUENTES_CSS quedó en la caché del SW
      const hojas = await page.evaluate(async () => {
        const urls = [];
        for (const n of await caches.keys()) for (const r of await (await caches.open(n)).keys()) if (r.url.startsWith('https://fonts.googleapis.com/')) urls.push(r.url);
        return urls.length;
      });
      assert.ok(hojas >= 2, `las 2 hojas de Google Fonts deben estar en caché (hay ${hojas})`);
      await capturar(page, `k3-con-red-controlada${sufijo}`);
    });

    await paso('el sitio público no queda bajo el Service Worker', async () => {
      const otra = await contexto.newPage();
      await otra.goto(`${BASE}/catalogo`);
      assert.equal(await otra.evaluate(() => Boolean(navigator.serviceWorker.controller)), false);
      const alcance = await otra.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).map((r) => new URL(r.scope).pathname));
      assert.deepEqual(alcance, ['/panel/']);
      await otra.close();
    });

    const antes27 = await existencia('DD-1110', 27);
    const antes26 = await existencia('DD-1045', 26);

    await paso('sin conexión (context.setOffline) la página se recarga desde la copia y el indicador dice "Sin conexión"', async () => {
      await contexto.setOffline(true);
      await page.reload();
      await page.locator('h1', { hasText: 'Punto de venta' }).waitFor();
      await page.locator('[data-dd-sinc-boton]').waitFor({ state: 'visible' });
      assert.match(await page.locator('[data-dd-sinc-boton]').getAttribute('aria-label'), /Sin conexión/);
      assert.match(await page.locator('[data-dd-sinc-insignia]').getAttribute('class'), /dd-insignia--advertencia/);
      assert.equal(await texto(page, '[data-dd-sinc-icono]'), 'cloud_off');
      const f = await fuentes(page);
      assert.equal(f.material, true, 'sin red, Material Symbols sigue cargada desde la caché del SW');
      assert.equal(f.montserrat, true, 'sin red, Montserrat sigue cargada desde la caché del SW');
      await capturar(page, `k3-sin-conexion${sufijo}`);
    });

    await paso('vende sin conexión: folio provisional V-PEND-n, aviso literal y descuento optimista', async () => {
      const tarjeta = page.locator('[data-dd-pdv-producto="DD-1110"]');
      await tarjeta.locator('select[name="talla"]').selectOption('27');
      const textoAntes = await tarjeta.locator('select[name="talla"] option[value="27"]').innerText();
      await tarjeta.locator('[data-dd-pdv-boton-agregar]').click();
      await page.locator('[data-dd-pdv-cobrar]').click();
      await page.locator('[data-dd-pdv-mensaje]', { hasText: 'Sin conexión: la venta se guardó en este equipo y se enviará al recuperar la red.' }).waitFor();
      const mensaje = await texto(page, '[data-dd-pdv-mensaje]');
      assert.match(mensaje, /Folio V-PEND-\d+/);
      const despues = await tarjeta.locator('select[name="talla"] option[value="27"]').innerText();
      assert.notEqual(despues, textoAntes, `descuento optimista: ${textoAntes} → ${despues}`);
      assert.match(despues, new RegExp(`\\(${antes27 - 1} disp\\)`));
      await page.locator('[data-dd-sinc-cifra]', { hasText: '1' }).waitFor();
      await capturar(page, `k3-venta-pendiente${sufijo}`);
    });

    await paso('otra caja vende el último par de DD-1045 talla 26 mientras este equipo vende uno sin red (V-PEND siguiente)', async () => {
      await contenedor.repos.existencias.fijar('DD-1045', EL_INGE, 26, 0);
      const tarjeta = page.locator('[data-dd-pdv-producto="DD-1045"]');
      await tarjeta.locator('select[name="talla"]').selectOption('26');
      await tarjeta.locator('[data-dd-pdv-boton-agregar]').click();
      await page.locator('[data-dd-pdv-cobrar]').click();
      await page.locator('[data-dd-sinc-cifra]', { hasText: '2' }).waitFor();
    });

    await paso('el modal de la cola lista las 2 ventas en orden, "Pendiente", con hora y "Sincronizar ahora" deshabilitado sin red', async () => {
      await page.locator('[data-dd-sinc-boton]').click();
      const modal = page.locator('#dd-modal-sincronizacion');
      await modal.waitFor({ state: 'visible' });
      const filas = modal.locator('[data-dd-sinc-operacion]');
      assert.equal(await filas.count(), 2);
      assert.match(await filas.nth(0).innerText(), /Venta · V-PEND-\d+[\s\S]*Pendiente[\s\S]*DD-1110 t27 ×1[\s\S]*Registrada a las \d{2}:\d{2}/);
      assert.match(await filas.nth(1).innerText(), /DD-1045 t26 ×1/);
      assert.equal(await modal.locator('[data-dd-sinc-ahora]').isDisabled(), true);
      await capturar(page, `cola-sin-conexion${sufijo}`);
      await modal.locator('[data-dd-cerrar="cerrar"]').first().click();
    });

    await paso('al cerrar sesión con pendientes se avisa', async () => {
      const b = page.locator('form[action="/cerrar-sesion"] [data-dd-confirmar]').first();
      assert.equal(await b.getAttribute('data-dd-confirmar'), 'Tienes 2 operaciones sin sincronizar. Si cierras sesión se enviarán cuando vuelvas a entrar en este equipo.');
    });

    let folios = [];
    await paso('vuelve la red: se sincroniza sola (evento online), toast con el folio definitivo y la otra queda "Con conflicto"', async () => {
      const pendientes = await page.evaluate(async () => (await import('/js/sincronizacion/cola.js')).listar());
      folios = pendientes.map((o) => o.folio);
      await contexto.setOffline(false);
      const toast = page.locator('.toast, [role="status"], [aria-live]').filter({ hasText: /1 operación sincronizada/ }).first();
      await toast.waitFor({ timeout: 15000 });
      const t = await toast.innerText();
      assert.match(t, new RegExp(`${folios[0]} → V-\\d{6}`));
      await page.locator('[data-dd-sinc-cifra]', { hasText: '1' }).waitFor();
      assert.match(await page.locator('[data-dd-sinc-insignia]').getAttribute('class'), /dd-insignia--peligro/);
      await capturar(page, `sincronizada${sufijo}`);
      const ventas = await contenedor.repos.ventas.listar({});
      assert.equal(ventas.length, ventasAntes + 1, 'solo la venta con existencia se aplicó');
      assert.equal(await existencia('DD-1110', 27), antes27 - 1);
      assert.equal(await existencia('DD-1045', 26), 0);
    });

    await paso('reenviar el mismo lote (p. ej. respuesta perdida) no duplica nada', async () => {
      const r = await page.evaluate(async (folioAplicado) => {
        // Se reconstruye la operación aplicada desde el servidor: misma venta, mismo idOperacion.
        const cola = await import('/js/sincronizacion/cola.js');
        const conflicto = (await cola.listar())[0];
        return { conflicto, folioAplicado };
      }, folios[0]);
      const aplicada = (await contenedor.repos.ventas.listar({}))[0];
      const lote = [
        { idOperacion: aplicada.idOperacion, tipo: 'venta', usuario: 'vendedor', sucursalId: EL_INGE, datos: { sucursalId: EL_INGE, formaPago: aplicada.formaPago, partidas: aplicada.partidas.map(({ sku, talla, pares }) => ({ sku, talla, pares })) } },
        { idOperacion: r.conflicto.idOperacion, tipo: 'venta', usuario: 'vendedor', sucursalId: EL_INGE, datos: r.conflicto.datos },
      ];
      const respuesta = await page.evaluate(async (operaciones) => {
        const x = await fetch('/api/v1/sincronizacion', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ operaciones }) });
        return x.json();
      }, lote);
      assert.equal(respuesta[0].resultado, 'aplicada');
      assert.equal(respuesta[0].folio, aplicada.folio);
      assert.equal(respuesta[1].resultado, 'rechazada');
      assert.equal((await contenedor.repos.ventas.listar({})).length, ventasAntes + 1);
      assert.equal(await existencia('DD-1110', 27), antes27 - 1);
    });

    await paso('el conflicto muestra su mensaje con "Reintentar" y "Descartar"; descartar pide confirmación y vacía la cola', async () => {
      await page.locator('[data-dd-sinc-boton]').click();
      const modal = page.locator('#dd-modal-sincronizacion');
      const fila = modal.locator('[data-dd-sinc-operacion]');
      assert.equal(await fila.count(), 1);
      assert.match(await fila.innerText(), /Con conflicto[\s\S]*Ya no hay existencia suficiente/);
      await capturar(page, `cola-conflicto${sufijo}`);
      // Reintentar sin existencia vuelve a dar conflicto (con un id nuevo: el rechazo anterior quedó guardado).
      const idAntes = await fila.getAttribute('data-dd-sinc-operacion');
      await fila.locator('[data-dd-sinc-reintentar]').click();
      await page.waitForFunction((id) => {
        const f = document.querySelector('#dd-modal-sincronizacion [data-dd-sinc-operacion]');
        return f && f.dataset.ddSincOperacion !== id && /Con conflicto/.test(f.innerText);
      }, idAntes, { timeout: 15000 });
      await modal.locator('[data-dd-sinc-descartar]').click();
      const dialogo = page.locator('dialog[open]', { hasText: 'Descartar operación' });
      await dialogo.waitFor();
      await dialogo.getByRole('button', { name: 'Descartar' }).click();
      await modal.locator('[data-dd-sinc-lista]', { hasText: 'No hay operaciones pendientes' }).waitFor();
      await modal.locator('[data-dd-cerrar="cerrar"]').first().click();
      await page.locator('[data-dd-sinc-boton]').waitFor({ state: 'hidden' });
    });

    await paso('apartados: confirmar sin conexión se encola (tarjeta "Confirmada" al instante) y se aplica al volver la red', async () => {
      const cliente = await crearContexto(contenedor.repos, { usuario: { id: 4, usuario: 'cliente1', nombre: 'Clienta Uno', rol: 'cliente', sucursalId: null }, sucursalTrabajoId: null });
      const { apartado } = await solicitarApartado(contenedor, cliente, { sku: 'DD-1110', sucursalId: EL_INGE, talla: ancho === 1280 ? 28 : 29, pares: 1 });
      await page.goto(`${BASE}/panel/apartados`);
      await esperarCopia(page, '/panel/apartados');
      await contexto.setOffline(true);
      await page.reload();
      const tarjeta = page.locator(`[data-dd-apartado="${apartado.folio}"]`);
      await tarjeta.locator('[data-dd-accion="confirmar"]').click();
      await tarjeta.locator('.dd-insignia', { hasText: 'Confirmada' }).waitFor();
      await page.locator('[data-dd-sinc-cifra]', { hasText: '1' }).waitFor();
      await capturar(page, `k4-confirmar-sin-conexion${sufijo}`);
      assert.equal((await contenedor.repos.apartados.obtener(apartado.folio)).estado, 'Registrada');
      await contexto.setOffline(false);
      await page.locator('[data-dd-sinc-boton]').waitFor({ state: 'hidden', timeout: 15000 });
      assert.equal((await contenedor.repos.apartados.obtener(apartado.folio)).estado, 'Confirmada');
    });

    await paso('una pantalla del panel nunca abierta muestra la página "Sin conexión"', async () => {
      await contexto.setOffline(true);
      await page.goto(`${BASE}/panel/movimientos`).catch(() => {});
      await page.locator('h1', { hasText: 'Sin conexión' }).waitFor();
      assert.match(await page.locator('main, body').first().innerText(), /Esta pantalla necesita haberse abierto al menos una vez con internet\./);
      await capturar(page, `sin-conexion-pagina${sufijo}`);
      await contexto.setOffline(false);
    });

    await contexto.close();
  }
  if (erroresConsola.length) console.log('\nErrores de consola (ajenos a la red):\n  ' + erroresConsola.join('\n  '));
  console.log(`\n${resultados.filter((r) => r[0] === 'ok').length} de ${resultados.length} comprobaciones correctas; errores de consola ajenos a la red: ${erroresConsola.length}`);
} finally {
  await navegador.close();
  servidor.close();
  ctx.limpiar();
}
