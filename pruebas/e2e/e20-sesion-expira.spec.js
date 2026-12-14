// Escenario 20 (§15): la sesión expira tras 30 min sin actividad (M-AUT-09). Se adelanta el reloj inyectable del
// servidor por IPC (pruebas/e2e/soporte/reloj-desplazable.mjs); la actividad renueva el plazo (6.20).
import { test, expect, servidorPorArchivo, entrar } from './soporte/comun.js';

const srv = servidorPorArchivo();
const MIN = 60 * 1000;
const M_AUT_09 = 'Tu sesión expiró por inactividad. Inicia sesión de nuevo.';

test('E20 · 29 min + actividad + 29 min sigue activa; 31 min sin actividad → M-AUT-09', async ({ page }) => {
  await entrar(page, srv, 'encargado');
  await page.goto('/panel/informes');
  // El SW del panel precarga páginas al instalarse; como la prueba salta el reloj, esa precarga podría contar como
  // actividad después del salto. Se espera a que termine para medir solo la regla 6.20 (no es un defecto: en uso
  // real la precarga ocurre en los primeros segundos).
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForLoadState('networkidle');

  await srv.avanzarReloj(29 * MIN);
  let r = await page.goto('/panel/apartados');
  expect(r.status()).toBe(200);
  await srv.avanzarReloj(29 * MIN); // 58 min desde el inicio, pero 29 desde la última actividad
  r = await page.goto('/panel/traspasos');
  expect(r.status()).toBe(200);

  await srv.avanzarReloj(31 * MIN);
  await page.goto('/panel/movimientos');
  await expect(page).toHaveURL(/\/iniciar-sesion\?.*expirada=1/);
  await expect(page.getByText(M_AUT_09)).toBeVisible();
  expect(new URL(page.url()).searchParams.get('siguiente')).toBe('/panel/movimientos');

  // Ya no hay sesión: la API responde 401; al volver a entrar el personal va a su pantalla inicial (P6)
  expect((await page.request.get('/api/v1/sesion')).status()).toBe(401);
  await page.getByLabel('Usuario').fill('encargado');
  await page.getByLabel('Contraseña', { exact: true }).fill(srv.contrasenas.get('encargado'));
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page).toHaveURL(/\/panel\/informes$/);
});

test('E20 · la API responde 401 sesion_expirada con M-AUT-09', async ({ page }) => {
  await entrar(page, srv, 'vendedor');
  expect((await page.request.get('/api/v1/sesion')).status()).toBe(200);
  await srv.avanzarReloj(31 * MIN);
  const r = await page.request.get('/api/v1/apartados');
  expect(r.status()).toBe(401);
  expect((await r.json()).error).toMatchObject({ tipo: 'sesion_expirada', mensaje: M_AUT_09 });
});
