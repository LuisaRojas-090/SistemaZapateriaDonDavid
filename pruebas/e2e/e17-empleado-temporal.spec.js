// Escenario 17 (§15): crear un empleado muestra su contraseña temporal una sola vez; al entrar debe cambiarla.
// También F11 (§9) y "Eliminar" con confirmación.
import { test, expect, servidorPorArchivo, entrar, otraSesion, esperarToast, aceptarConfirmacion, CONTRASENA_NUEVA_E2E } from './soporte/comun.js';

const srv = servidorPorArchivo();

test('E17 · alta de empleado → temporal una sola vez → al entrar debe cambiarla', async ({ page, browser }, info) => {
  await entrar(page, srv, 'admin');
  await page.goto('/panel/empleados');
  const f = page.getByRole('region', { name: 'Nuevo empleado' });
  let temporal;

  await test.step('crear "Pedro Prueba" (pedro.qa) vendedor en Her-Vaz → modal con la temporal', async () => {
    await f.getByLabel('Nombre completo').fill('Pedro Prueba');
    await f.getByLabel('Usuario').fill('pedro.qa');
    await f.getByLabel('Rol').selectOption({ label: 'Vendedor' });
    await f.getByLabel('Sucursal').selectOption({ label: 'Her-Vaz' });
    await f.getByRole('button', { name: 'Crear empleado' }).click();
    const modal = page.locator('#dd-modal-contrasena');
    await expect(modal).toBeVisible();
    await expect(modal).toContainText('Anótala y entrégala al empleado; no se volverá a mostrar.');
    await expect(modal.locator('[data-dd-contrasena-usuario]')).toContainText('pedro.qa');
    temporal = (await modal.locator('[data-dd-contrasena-texto]').textContent()).trim();
    expect(temporal).toMatch(/^[A-Za-z0-9]{8}$/);
    await esperarToast(page, 'Empleado creado');
    await modal.getByRole('button', { name: 'Listo' }).click();
    await expect(modal).toBeHidden();
    await expect(modal.locator('[data-dd-contrasena-texto]')).toHaveText('');
  });

  await test.step('la temporal no vuelve a aparecer (HTML de K8 ni API)', async () => {
    await page.reload();
    expect(await page.content()).not.toContain(temporal);
    const api = await (await page.request.get('/api/v1/empleados')).text();
    expect(api).not.toContain(temporal);
    await expect(page.getByRole('article', { name: 'Pedro Prueba (pedro.qa)' })).toContainText('Contraseña temporal pendiente de cambiar');
  });

  await test.step('el empleado entra con la temporal → obligado a cambiarla → Punto de venta', async () => {
    const emp = await otraSesion(browser, srv, info);
    await emp.page.goto('/iniciar-sesion');
    await emp.page.getByLabel('Usuario').fill('pedro.qa');
    await emp.page.getByLabel('Contraseña', { exact: true }).fill(temporal);
    await emp.page.getByRole('button', { name: 'Iniciar sesión' }).click();
    await expect(emp.page).toHaveURL(/\/cambiar-contrasena$/);
    await emp.page.goto('/panel/punto-de-venta');
    await expect(emp.page).toHaveURL(/\/cambiar-contrasena$/);
    await emp.page.getByLabel('Contraseña actual').fill(temporal);
    await emp.page.getByLabel('Nueva contraseña', { exact: true }).fill(temporal);
    await emp.page.getByLabel('Confirma la nueva contraseña').fill(temporal);
    await emp.page.getByRole('button', { name: 'Guardar contraseña' }).click();
    await expect(emp.page.locator('[data-dd-error-de="nueva"]')).not.toHaveText(''); // distinta de la actual
    await emp.page.getByLabel('Contraseña actual').fill(temporal);
    await emp.page.getByLabel('Nueva contraseña', { exact: true }).fill(CONTRASENA_NUEVA_E2E);
    await emp.page.getByLabel('Confirma la nueva contraseña').fill(CONTRASENA_NUEVA_E2E);
    await emp.page.getByRole('button', { name: 'Guardar contraseña' }).click();
    await expect(emp.page).toHaveURL(/\/panel\/punto-de-venta$/);
    await expect(emp.page.getByText(/modelos en Her-Vaz/)).toBeVisible();
    await emp.ctx.close();
  });

  await test.step('Eliminar con confirmación → ya no puede iniciar sesión (M-AUT-10)', async () => {
    const card = page.getByRole('article', { name: 'Pedro Prueba (pedro.qa)' });
    await card.getByRole('button', { name: 'Eliminar a pedro.qa' }).click();
    await expect(page.locator('dialog[open]').last()).toContainText('¿Eliminar el acceso de pedro.qa? Ya no podrá iniciar sesión.');
    await aceptarConfirmacion(page, 'Eliminar');
    await expect(card).toHaveCount(0);
    const r = await page.request.fetch('/api/v1/sesion', { method: 'POST', data: { usuario: 'pedro.qa', contrasena: CONTRASENA_NUEVA_E2E }, headers: { cookie: '' } });
    expect([401, 403]).toContain(r.status());
  });
});

test('E17 · F11: obligatorios a la vez; usuario inválido o repetido', async ({ page }) => {
  await entrar(page, srv, 'admin');
  await page.goto('/panel/empleados');
  const f = page.getByRole('region', { name: 'Nuevo empleado' });
  await f.getByRole('button', { name: 'Crear empleado' }).click();
  await expect(f.locator('[data-dd-error-de="nombre"]')).not.toHaveText('');
  await expect(f.locator('[data-dd-error-de="usuario"]')).not.toHaveText('');
  await expect(f.locator('[data-dd-error-de="sucursal"]')).toHaveText('Elige la sucursal.');
  await f.getByLabel('Nombre completo').fill('Otra Persona');
  await f.getByLabel('Usuario').fill('con espacio');
  await f.getByLabel('Sucursal').selectOption({ label: 'Don David' });
  await f.getByRole('button', { name: 'Crear empleado' }).click();
  await expect(f.locator('[data-dd-error-de="usuario"]')).not.toHaveText('');
  await f.getByLabel('Usuario').fill('vendedor');
  await f.getByRole('button', { name: 'Crear empleado' }).click();
  await expect(f.getByText('Ese usuario ya existe. Elige otro.').first()).toBeVisible();
  await expect(f.getByLabel('Nombre completo')).toHaveValue('Otra Persona');
  // No se puede eliminar al propio admin: no hay botón
  await expect(page.getByRole('button', { name: 'Eliminar a admin' })).toHaveCount(0);
});
