// Escenario 1 (§15): iniciar sesión con cada rol lleva a su pantalla inicial; con contraseña temporal obliga a cambiarla.
// También F1 (§9): obligatorios, todos los errores a la vez, `siguiente` solo interno.
import { test, expect, servidorPorArchivo, crearCliente, CONTRASENA_NUEVA_E2E } from './soporte/comun.js';

const srv = servidorPorArchivo();

async function enviarF1(page, usuario, contrasena) {
  await page.getByLabel('Usuario').fill(usuario);
  await page.getByLabel('Contraseña', { exact: true }).fill(contrasena);
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
}

const INICIAL = { admin: '/panel/informes', encargado: '/panel/informes', vendedor: '/panel/punto-de-venta' };

for (const rol of ['admin', 'encargado', 'vendedor']) {
  test(`E01 · ${rol}: temporal obliga a cambiarla y luego entra a su pantalla inicial`, async ({ page, context }) => {
    await test.step('entra con la contraseña temporal → /cambiar-contrasena', async () => {
      await page.goto('/iniciar-sesion');
      await enviarF1(page, rol, srv.contrasenas.get(rol));
      await expect(page).toHaveURL(/\/cambiar-contrasena$/);
      await expect(page.getByRole('heading', { name: 'Cambiar contraseña', level: 1 })).toBeVisible();
    });
    await test.step('no deja navegar a otra pantalla hasta cambiarla', async () => {
      await page.goto(INICIAL[rol]);
      await expect(page).toHaveURL(/\/cambiar-contrasena$/);
      const api = await page.request.get('/api/v1/apartados');
      expect(api.status()).toBe(403);
    });
    await test.step('F3: confirmación distinta → M-AUT-08 sin perder lo capturado', async () => {
      await page.getByLabel('Contraseña actual').fill(srv.contrasenas.get(rol));
      await page.getByLabel('Nueva contraseña', { exact: true }).fill(CONTRASENA_NUEVA_E2E);
      await page.getByLabel('Confirma la nueva contraseña').fill('otra-distinta');
      await page.getByRole('button', { name: 'Guardar contraseña' }).click();
      await expect(page.getByText('Las contraseñas no coinciden.').first()).toBeVisible();
    });
    await test.step('cambia la contraseña → pantalla inicial del rol', async () => {
      await page.getByLabel('Contraseña actual').fill(srv.contrasenas.get(rol));
      await page.getByLabel('Nueva contraseña', { exact: true }).fill(CONTRASENA_NUEVA_E2E);
      await page.getByLabel('Confirma la nueva contraseña').fill(CONTRASENA_NUEVA_E2E);
      await page.getByRole('button', { name: 'Guardar contraseña' }).click();
      await expect(page).toHaveURL(new RegExp(`${INICIAL[rol]}$`));
      srv.contrasenas.set(rol, CONTRASENA_NUEVA_E2E);
    });
    await test.step('sale y vuelve a entrar con la nueva → pantalla inicial directa', async () => {
      await context.clearCookies();
      await page.goto('/iniciar-sesion');
      await enviarF1(page, rol, CONTRASENA_NUEVA_E2E);
      await expect(page).toHaveURL(new RegExp(`${INICIAL[rol]}$`));
    });
    await test.step('con sesión, /iniciar-sesion redirige a la pantalla inicial', async () => {
      await page.goto('/iniciar-sesion');
      await expect(page).toHaveURL(new RegExp(`${INICIAL[rol]}$`));
    });
  });
}

test('E01 · cliente: vuelve a `siguiente` interno o a /catalogo; nunca a otro dominio', async ({ page, context }) => {
  await crearCliente(page, srv, 'cli.e01');
  await context.clearCookies();
  await page.goto('/iniciar-sesion?siguiente=%2Fproducto%2FDD-1110');
  await enviarF1(page, 'cli.e01', CONTRASENA_NUEVA_E2E);
  await expect(page).toHaveURL(/\/producto\/DD-1110/);

  await context.clearCookies();
  await page.goto('/iniciar-sesion?siguiente=https%3A%2F%2Fejemplo.com%2F');
  await enviarF1(page, 'cli.e01', CONTRASENA_NUEVA_E2E);
  await expect(page).toHaveURL(/\/catalogo$/);
});

test('E01 · F1: obligatorios vacíos muestran todos los errores a la vez; usuario se normaliza', async ({ page }) => {
  await page.goto('/iniciar-sesion');
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page.locator('[data-dd-error-de="usuario"]')).toHaveText('Este campo es obligatorio.');
  await expect(page.locator('[data-dd-error-de="contrasena"]')).toHaveText('Este campo es obligatorio.');
  await expect(page.locator('.dd-resumen-errores').first()).toBeVisible();

  await page.getByLabel('Usuario').fill('ab');
  await page.getByLabel('Contraseña', { exact: true }).fill('x');
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page.locator('[data-dd-error-de="usuario"]')).toHaveText('Debe tener al menos 3 caracteres.');

  // "  ADMIN  " se recorta y pasa a minúsculas (F1): credenciales malas dan M-AUT-01, no error de formato.
  await page.getByLabel('Usuario').fill('  ADMIN  ');
  await page.getByLabel('Contraseña', { exact: true }).fill('incorrecta');
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page.getByText('Usuario o contraseña incorrectos.').first()).toBeVisible();
  await expect(page.getByLabel('Usuario')).toHaveValue(/admin/i);
});
