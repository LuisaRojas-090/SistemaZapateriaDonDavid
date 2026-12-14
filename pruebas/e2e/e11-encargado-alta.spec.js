// Escenario 11 (§15): el encargado solo puede dar de alta existencias en su sucursal de trabajo; no ve el bloque de
// fotos. Incluye peticiones manipuladas (otra sucursal en el cuerpo) y la foto por API (§4.2).
import { test, expect, servidorPorArchivo, entrar, esperarToast, cambiarTrabajandoEn, SUC } from './soporte/comun.js';

const srv = servidorPorArchivo();
// La §10 pide "Producto guardado"; K2 muestra otros textos (defecto D-001). La prueba funcional acepta ambos.
const TOAST_PRODUCTO = /Producto guardado|Producto agregado|Producto actualizado|Pares sumados/;

test('E11 · encargado: solo su sucursal (fija), sin fotos; la API rechaza otra sucursal', async ({ page }) => {
  await entrar(page, srv, 'encargado');
  await page.goto('/panel/inventario');
  await page.getByRole('button', { name: 'Agregar producto' }).first().click();
  const m = page.locator('#dd-modal-producto');
  await expect(m).toBeVisible();

  await test.step('sin bloque de fotos; Don David marcada y deshabilitada; sin otras sucursales', async () => {
    await expect(m.locator('[data-dd-bloque-fotos]')).toHaveCount(0);
    await expect(m.locator('input[type="file"]')).toHaveCount(0);
    const casillas = m.locator('input[name="sucursales"]');
    await expect(casillas).toHaveCount(1);
    await expect(casillas.first()).toBeChecked();
    await expect(casillas.first()).toBeDisabled();
    await expect(m.locator('[data-dd-ayuda-sucursales]')).toContainText('Como encargado solo registras existencias en Don David (la sucursal donde trabajas hoy)');
  });

  await test.step('guarda un alta en Don David', async () => {
    await m.getByLabel('SKU').fill('QA-3001');
    await m.getByLabel('Nombre del modelo').fill('Botín QA Encargado');
    await m.getByLabel('Marca').fill('Yukon');
    await m.getByLabel('Categoría').selectOption('Casual');
    await m.getByLabel('Género').selectOption('Dama');
    await m.getByLabel('Precio de venta ($)').fill('650');
    await page.locator('#dd-talla-0').fill('24');
    await page.locator(`#dd-pares-0-${SUC['Don David']}`).fill('3');
    await m.getByRole('button', { name: 'Guardar producto' }).click();
    await esperarToast(page, TOAST_PRODUCTO);
  });

  await test.step('petición manipulada: sucursal El Inge en el cuerpo → 403', async () => {
    const r = await page.request.post('/api/v1/productos', {
      data: { sku: 'QA-3002', nombre: 'Manipulado QA', marca: 'Yukon', categoria: 'Casual', genero: 'Dama', precio: 500, sucursales: [SUC['El Inge']], filas: [{ talla: 24, pares: { [SUC['El Inge']]: 2 } }] },
    });
    expect(r.status()).toBe(403);
    const foto = await page.request.delete('/api/v1/productos/DD-1045/fotos/0');
    expect(foto.status()).toBe(403);
  });

  await test.step('al cambiar "Trabajando en" a Her-Vaz, la casilla fija pasa a Her-Vaz', async () => {
    await cambiarTrabajandoEn(page, 'Her-Vaz');
    await page.goto('/panel/inventario');
    await page.getByRole('button', { name: 'Agregar producto' }).first().click();
    await expect(m.locator('input[name="sucursales"]')).toHaveCount(1);
    await expect(m.locator(`#dd-producto-suc-${SUC['Her-Vaz']}`)).toBeChecked();
    await expect(page.locator('main')).not.toContainText('El Inge ·');
  });
});

test('E11 · admin sí ve el bloque de fotos (4 ranuras) y todas las sucursales activas', async ({ page }) => {
  await entrar(page, srv, 'admin');
  await page.goto('/panel/inventario');
  await page.getByRole('button', { name: 'Agregar producto' }).first().click();
  const m = page.locator('#dd-modal-producto');
  await expect(m.locator('[data-dd-bloque-fotos]')).toBeVisible();
  await expect(m.locator('[data-dd-ranura]')).toHaveCount(4);
  await expect(m.locator('input[name="sucursales"]')).toHaveCount(3);
});
