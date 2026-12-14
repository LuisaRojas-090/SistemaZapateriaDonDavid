// Utilidades compartidas de la suite e2e (agente 14 QA).
import { test as base, expect } from '@playwright/test';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { arrancarServidor, CONTRASENA_NUEVA_E2E, RAIZ, WHATSAPP_GENERAL_E2E } from './servidor.js';

export { expect, RAIZ, CONTRASENA_NUEVA_E2E };
export const WHATSAPP = WHATSAPP_GENERAL_E2E;

export const SUC = Object.freeze({ 'Don David': 1, 'El Inge': 2, 'Her-Vaz': 3 });
export const PANTALLAS = Object.freeze({
  informes: '/panel/informes',
  inventario: '/panel/inventario',
  'punto-de-venta': '/panel/punto-de-venta',
  apartados: '/panel/apartados',
  movimientos: '/panel/movimientos',
  traspasos: '/panel/traspasos',
  clientes: '/panel/clientes',
  empleados: '/panel/empleados',
  sucursales: '/panel/sucursales',
});
export const PERMISOS_PANTALLA = Object.freeze({
  admin: Object.keys(PANTALLAS),
  encargado: ['informes', 'inventario', 'punto-de-venta', 'apartados', 'movimientos', 'traspasos'],
  vendedor: ['punto-de-venta', 'apartados', 'movimientos', 'traspasos'],
});

// Mensaje de consola que la especificación provoca a propósito (D-26): respuesta 4xx exigida.
export const esCodigoEsperado = (texto) => /Failed to load resource: the server responded with a status of 4\d\d/.test(texto);

/**
 * `test` con registro de consola automático: guarda errores, advertencias y excepciones de cada página
 * en `pruebas/e2e/.resultados/consola/<proyecto>/<prueba>.json` para el escenario 23 y el reporte.
 */
const CACHE_FUENTES = path.join(RAIZ, 'pruebas/e2e/.cache-fuentes');

/**
 * Las fuentes de Google se sirven desde una caché en disco tras la primera descarga: la red de pruebas tiene
 * latencias de hasta 11 s hacia fonts.googleapis.com y volvía intermitentes las navegaciones. No cambia lo que
 * se prueba: si la CSP o el Service Worker bloquean la petición, nunca llega aquí y el error sigue apareciendo.
 */
async function servirFuentesDesdeCache(context) {
  await context.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, async (route) => {
    const url = route.request().url();
    const clave = crypto.createHash('sha1').update(url).digest('hex');
    const archivo = path.join(CACHE_FUENTES, clave);
    try {
      if (fs.existsSync(`${archivo}.json`)) {
        const meta = JSON.parse(fs.readFileSync(`${archivo}.json`, 'utf8'));
        return await route.fulfill({ status: 200, headers: meta.headers, body: fs.readFileSync(archivo) });
      }
      const resp = await route.fetch({ timeout: 30_000 });
      const body = await resp.body();
      if (resp.status() === 200) {
        fs.mkdirSync(CACHE_FUENTES, { recursive: true });
        const tmp = `${archivo}.${process.pid}.tmp`;
        fs.writeFileSync(tmp, body);
        fs.renameSync(tmp, archivo);
        const headers = { ...resp.headers() };
        delete headers['content-encoding'];
        delete headers['content-length'];
        fs.writeFileSync(`${archivo}.json`, JSON.stringify({ headers }));
      }
      return await route.fulfill({ response: resp, body });
    } catch {
      return route.abort().catch(() => {});
    }
  });
}

export const test = base.extend({
  context: async ({ context }, use) => {
    await servirFuentesDesdeCache(context);
    await use(context);
  },
  registroConsola: [
    async ({ context }, use, info) => {
      const registro = [];
      const escuchar = (page) => {
        page.on('console', (m) => {
          if (m.type() === 'error' || m.type() === 'warning') registro.push({ tipo: m.type(), texto: m.text(), url: page.url() });
        });
        page.on('pageerror', (e) => registro.push({ tipo: 'pageerror', texto: e.message, url: page.url() }));
      };
      context.pages().forEach(escuchar);
      context.on('page', escuchar);
      await use(registro);
      if (registro.length) {
        const dir = path.join(RAIZ, 'pruebas/e2e/.resultados/consola', info.project.name);
        fs.mkdirSync(dir, { recursive: true });
        const nombre = info.titlePath.slice(1).join(' › ').replace(/[^\w.-]+/g, '_').slice(0, 150);
        fs.writeFileSync(path.join(dir, `${nombre}.json`), JSON.stringify(registro, null, 2));
      }
    },
    { auto: true },
  ],
});

/**
 * Levanta un servidor con la semilla para el archivo actual (equivale a `npm run datos:reiniciar`).
 * Devuelve un objeto con la misma forma que `arrancarServidor` (url, avanzarReloj, contrasenas…).
 */
export function servidorPorArchivo(opciones) {
  const ref = { actual: null, promesa: null };
  const asegurar = async () => {
    ref.promesa ??= arrancarServidor(opciones).then((s) => (ref.actual = s));
    return ref.promesa;
  };
  test.beforeAll(asegurar);
  test.afterAll(async () => {
    await ref.actual?.cerrar();
    ref.actual = null;
    ref.promesa = null;
  });
  test.use({
    baseURL: async ({}, use) => {
      const s = await asegurar();
      await use(s.url);
    },
  });
  return new Proxy({}, { get: (_, k) => ref.actual?.[k] });
}

const esCelular = (page) => (page.viewportSize()?.width ?? 1280) < 768;
export { esCelular };

/** Inicia sesión por API (comparte cookies con la página). Cambia la contraseña temporal la primera vez. */
export async function entrar(page, srv, usuario) {
  const contrasena = srv.contrasenas.get(usuario);
  if (!contrasena) throw new Error(`Sin contraseña conocida para ${usuario}`);
  const r = await page.request.post('/api/v1/sesion', { data: { usuario, contrasena } });
  expect(r.status(), `inicio de sesión de ${usuario}`).toBe(200);
  const cuerpo = await r.json();
  if (cuerpo.debeCambiarContrasena) {
    const c = await page.request.put('/api/v1/sesion/contrasena', {
      data: { actual: contrasena, nueva: CONTRASENA_NUEVA_E2E, confirmacion: CONTRASENA_NUEVA_E2E },
    });
    expect(c.status(), `cambio de contraseña temporal de ${usuario}`).toBe(200);
    srv.contrasenas.set(usuario, CONTRASENA_NUEVA_E2E);
    srv.temporales.delete(usuario);
  }
  return cuerpo;
}

/** Crea un cliente por API (queda con sesión en ese contexto). */
export async function crearCliente(page, srv, usuario, nombre = 'Cliente Prueba QA', telefono = '4180000000') {
  const r = await page.request.post('/api/v1/clientes', { data: { nombre, usuario, telefono, contrasena: CONTRASENA_NUEVA_E2E } });
  expect(r.status(), `alta de cliente ${usuario}`).toBe(201);
  srv.contrasenas.set(usuario, CONTRASENA_NUEVA_E2E);
  return r.json();
}

/** Nuevo contexto del mismo navegador con su propia sesión (mismo tamaño que el proyecto). */
export async function otraSesion(browser, srv, info, usuario) {
  const uso = info.project.use;
  const ctx = await browser.newContext({
    baseURL: srv.url,
    viewport: uso.viewport,
    isMobile: uso.isMobile,
    hasTouch: uso.hasTouch,
    deviceScaleFactor: uso.deviceScaleFactor,
    locale: 'es-MX',
    timezoneId: 'America/Mexico_City',
  });
  await servirFuentesDesdeCache(ctx);
  const page = await ctx.newPage();
  if (usuario) await entrar(page, srv, usuario);
  return { ctx, page };
}

/** Cambia "Trabajando en" desde la interfaz (barra en escritorio, menú en celular/tableta). */
export async function cambiarTrabajandoEn(page, nombre) {
  let selector = page.locator('[data-dd-trabajando-en]:visible');
  if (!(await selector.count())) {
    await page.getByRole('button', { name: 'Menú' }).click();
    selector = page.locator('[data-dd-trabajando-en]:visible');
  }
  await Promise.all([page.waitForLoadState('load'), selector.first().selectOption({ label: nombre })]);
  await page.waitForLoadState('networkidle').catch(() => {});
  await expect(page.locator('[data-dd-trabajando-en]').first()).toHaveValue(String(SUC[nombre]));
}

/** Espera un toast con el texto dado. */
export async function esperarToast(page, texto) {
  await expect(page.locator('.dd-toast').filter({ hasText: texto }).first()).toBeVisible();
}

/** Acepta el diálogo de confirmación (ui/confirmar.js) pulsando su botón de aceptar. */
export async function aceptarConfirmacion(page, textoAceptar) {
  const dialogo = page.locator('dialog[open]').last();
  await expect(dialogo).toBeVisible();
  await dialogo.getByRole('button', { name: textoAceptar, exact: true }).click();
}

/** Mide el desbordamiento horizontal del documento. */
export async function desbordeHorizontal(page) {
  return page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
}

/** Existencia de un SKU/talla en una sucursal, leída del punto de venta (API). */
export async function existencia(page, sku, talla, sucursalId) {
  const r = await page.request.get(`/api/v1/punto-de-venta/productos?sucursal=${sucursalId}`);
  expect(r.status()).toBe(200);
  const { productos } = await r.json();
  const p = productos.find((x) => x.sku === sku);
  return p?.tallas.find((t) => t.talla === talla)?.pares ?? 0;
}

export const uuid = () => crypto.randomUUID();

/** Guarda una captura como evidencia en docs/qa/capturas/<subcarpeta>/<nombre>.png. */
export async function capturar(page, info, nombre, opciones = {}) {
  const dir = path.join(RAIZ, 'docs/qa/capturas', opciones.carpeta || 'evidencia');
  fs.mkdirSync(dir, { recursive: true });
  const archivo = path.join(dir, `${nombre}-${info.project.name}.png`);
  await page.screenshot({ path: archivo, fullPage: opciones.fullPage ?? false });
  return archivo;
}
