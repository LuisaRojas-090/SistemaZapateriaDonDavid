// Escenario 2 (§15): 5 intentos fallidos de inicio de sesión en 15 min → M-AUT-02 (clave IP + usuario, D-05).
import { test, expect, servidorPorArchivo } from './soporte/comun.js';

const srv = servidorPorArchivo();
const M_AUT_01 = 'Usuario o contraseña incorrectos.';
const M_AUT_02 = 'Demasiados intentos. Espera 15 minutos e inténtalo de nuevo.';

async function intentar(page, usuario, contrasena) {
  await page.goto('/iniciar-sesion');
  await page.getByLabel('Usuario').fill(usuario);
  await page.getByLabel('Contraseña', { exact: true }).fill(contrasena);
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await page.waitForLoadState('domcontentloaded');
}

test('E02 · 5 fallos → el 6.º intento (aunque sea correcto) muestra M-AUT-02', async ({ page }) => {
  for (let i = 1; i <= 5; i++) {
    await test.step(`intento fallido ${i}`, async () => {
      await intentar(page, 'vendedor', `mala-${i}`);
      await expect(page.getByText(M_AUT_01).first()).toBeVisible();
      await expect(page.getByText(M_AUT_02)).toHaveCount(0);
    });
  }
  await test.step('6.º intento con la contraseña correcta → bloqueado', async () => {
    await intentar(page, 'vendedor', srv.contrasenas.get('vendedor'));
    await expect(page.getByText(M_AUT_02).first()).toBeVisible();
    await expect(page).not.toHaveURL(/\/panel\//);
  });
  await test.step('la API comparte el conteo: 429 demasiadas_peticiones', async () => {
    const r = await page.request.post('/api/v1/sesion', { data: { usuario: 'vendedor', contrasena: srv.contrasenas.get('vendedor') } });
    expect(r.status()).toBe(429);
    expect((await r.json()).error).toMatchObject({ tipo: 'demasiadas_peticiones', mensaje: M_AUT_02 });
  });
  await test.step('otro usuario desde la misma IP no queda bloqueado (D-05: IP + usuario)', async () => {
    const r = await page.request.post('/api/v1/sesion', { data: { usuario: 'encargado', contrasena: srv.contrasenas.get('encargado') } });
    expect(r.status()).toBe(200);
  });
});

test('E02 · inexistente y contraseña incorrecta dan el mismo mensaje', async ({ page }) => {
  await intentar(page, 'no.existe.qa', 'loquesea');
  await expect(page.getByText(M_AUT_01).first()).toBeVisible();
  await intentar(page, 'admin', 'incorrecta');
  await expect(page.getByText(M_AUT_01).first()).toBeVisible();
});
