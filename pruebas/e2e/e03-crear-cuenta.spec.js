// Escenario 3 (§15): un cliente crea su cuenta, queda con sesión y vuelve a la página de donde venía.
// También F2 (§9, §10): todos los errores a la vez, mensajes exactos, nada capturado se pierde, usuario duplicado.
import { test, expect, servidorPorArchivo, crearCliente } from './soporte/comun.js';

const srv = servidorPorArchivo();
const ORIGEN = '/producto/DD-1110?suc=Her-Vaz&talla=30';

async function llenarF2(page, { nombre, usuario, telefono, contrasena }) {
  await page.getByLabel('Nombre completo').fill(nombre);
  await page.getByLabel('Usuario').fill(usuario);
  await page.getByLabel('Teléfono (10 dígitos)').fill(telefono);
  await page.getByLabel('Contraseña (mín. 6)').fill(contrasena);
}

test('E03 · desde el detalle: Entrar → Crear cuenta → vuelve al detalle con sesión', async ({ page }) => {
  await page.goto(ORIGEN);
  await page.locator('a[href^="/iniciar-sesion"]:visible').first().click();
  await expect(page).toHaveURL(/\/iniciar-sesion\?siguiente=/);
  await page.getByRole('link', { name: 'Crear cuenta' }).click();
  await expect(page).toHaveURL(/\/crear-cuenta\?siguiente=/);
  await expect(page.getByText('Necesitas cuenta para apartar. Ver el catálogo no la requiere.')).toBeVisible();

  await llenarF2(page, { nombre: 'Ana López', usuario: 'ana.lopez', telefono: '418 123-4567', contrasena: 'secreta1' });
  await page.getByRole('button', { name: 'Crear cuenta' }).click();
  await expect(page).toHaveURL(/\/producto\/DD-1110\?/);
  expect(new URL(page.url()).searchParams.get('talla')).toBe('30');

  const sesion = await page.request.get('/api/v1/sesion');
  expect(sesion.status()).toBe(200);
  const s = await sesion.json();
  expect(s.rol).toBe('cliente');
  expect(s.usuario.telefono).toBe('4181234567'); // se quitan espacios y guiones
  // En la barra ya no aparece "Entrar"
  await expect(page.locator('a[href^="/iniciar-sesion"]:visible')).toHaveCount(0);
});

test('E03 · F2: errores a la vez con los textos de la §10 y sin perder lo capturado', async ({ page }) => {
  await page.goto('/crear-cuenta');
  await page.getByRole('button', { name: 'Crear cuenta' }).click();
  for (const campo of ['nombre', 'usuario', 'telefono', 'contrasena']) {
    await expect(page.locator(`[data-dd-error-de="${campo}"]`)).toHaveText('Este campo es obligatorio.');
  }

  await llenarF2(page, { nombre: 'Ana López', usuario: 'Ana López', telefono: '12345', contrasena: '12345' });
  await page.getByRole('button', { name: 'Crear cuenta' }).click();
  await expect(page.locator('[data-dd-error-de="usuario"]')).toHaveText('El usuario debe tener 3 o más letras o números, sin espacios.');
  await expect(page.locator('[data-dd-error-de="telefono"]')).toHaveText('El teléfono debe tener 10 dígitos.');
  await expect(page.locator('[data-dd-error-de="contrasena"]')).toHaveText('La contraseña debe tener al menos 6 caracteres.');
  await expect(page.locator('[data-dd-error-de="nombre"]')).toHaveText('');
  await expect(page.getByLabel('Nombre completo')).toHaveValue('Ana López');
  await expect(page.getByLabel('Teléfono (10 dígitos)')).toHaveValue('12345');
});

test('E03 · F2: usuario existente (personal o cliente) → M-AUT-03 desde el servidor', async ({ page, context }) => {
  await crearCliente(page, srv, 'beto.qa');
  await context.clearCookies();
  for (const usuario of ['beto.qa', 'vendedor']) {
    await page.goto('/crear-cuenta');
    await llenarF2(page, { nombre: 'Otro Cliente', usuario, telefono: '4181112233', contrasena: 'secreta1' });
    await page.getByRole('button', { name: 'Crear cuenta' }).click();
    await expect(page.locator('[data-dd-error-de="usuario"]')).toHaveText('Ese usuario ya existe. Elige otro.');
    await expect(page.getByLabel('Nombre completo')).toHaveValue('Otro Cliente');
  }
});
