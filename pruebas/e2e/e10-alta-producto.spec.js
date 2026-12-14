// Escenario 10 (§15): alta de un producto nuevo en Don David y Her-Vaz con tallas distintas; aparece en el catálogo
// solo con esas sucursales; editarlo y desmarcar Her-Vaz da de baja sus pares con movimiento.
// También F5 (§9): todos los errores a la vez, talla 17/18/35/36, SKU existente suma con confirmación, Eliminar.
import { test, expect, servidorPorArchivo, entrar, esperarToast, aceptarConfirmacion, SUC } from './soporte/comun.js';

const srv = servidorPorArchivo();
// La §10 pide "Producto guardado" para alta, edición y suma (D-001, verificado el 13/12/2026).
const TOAST_PRODUCTO = /Producto guardado/;
const modal = (page) => page.locator('#dd-modal-producto');
const marcarSucursal = (page, nombre) => page.locator(`label[for="dd-producto-suc-${SUC[nombre]}"]`).click();

async function datosGenerales(page, { sku, nombre, precio = '999' }) {
  const m = modal(page);
  await m.getByLabel('SKU').fill(sku);
  await m.getByLabel('Nombre del modelo').fill(nombre);
  await m.getByLabel('Marca').fill('Duran');
  await m.getByLabel('Categoría').selectOption('Trabajo');
  await m.getByLabel('Género').selectOption('Caballero');
  await m.getByLabel('Material').fill('Piel vacuno');
  await m.getByLabel('Precio de venta ($)').fill(precio);
}

test('E10 · alta en Don David y Her-Vaz → catálogo solo con esas → editar y desmarcar Her-Vaz → baja con movimiento', async ({ page }) => {
  await entrar(page, srv, 'admin');
  await page.goto('/panel/inventario');

  await test.step('alta QA-2001: T25 (DD 2, HV 1) y T27 (DD 1, HV 3)', async () => {
    await page.getByRole('button', { name: 'Agregar producto' }).first().click();
    await expect(modal(page).getByRole('heading', { name: 'Agregar nuevo producto' })).toBeVisible();
    await datosGenerales(page, { sku: 'qa-2001', nombre: 'Bota QA Multisucursal' });
    await marcarSucursal(page, 'Don David');
    await marcarSucursal(page, 'Her-Vaz');
    await page.locator('#dd-talla-0').fill('25');
    await page.locator(`#dd-pares-0-${SUC['Don David']}`).fill('2');
    await page.locator(`#dd-pares-0-${SUC['Her-Vaz']}`).fill('1');
    await modal(page).getByRole('button', { name: 'Agregar talla' }).click();
    await page.locator('#dd-talla-1').fill('27');
    await page.locator(`#dd-pares-1-${SUC['Don David']}`).fill('1');
    await page.locator(`#dd-pares-1-${SUC['Her-Vaz']}`).fill('3');
    await modal(page).getByRole('button', { name: 'Guardar producto' }).click();
    await esperarToast(page, TOAST_PRODUCTO);
    await expect(modal(page)).toBeHidden();
    await expect(page.locator('main')).toContainText('QA-2001'); // SKU en mayúsculas
  });

  await test.step('catálogo: aparece solo con Don David y Her-Vaz', async () => {
    await page.goto('/catalogo?buscar=QA-2001');
    const tarjeta = page.locator('main article:visible').filter({ hasText: 'Bota QA Multisucursal' });
    await expect(tarjeta).toHaveCount(1);
    await expect(tarjeta.locator('[data-dd-chip-sucursal]')).toHaveText(['Don David', 'Her-Vaz']);
  });

  await test.step('editar: desmarcar Her-Vaz pide confirmación y da de baja sus pares', async () => {
    await page.goto('/panel/inventario');
    await page.getByRole('button', { name: 'Editar Bota QA Multisucursal' }).click();
    await expect(modal(page).getByRole('heading', { name: 'Editar producto, sucursales y tallas' })).toBeVisible();
    await expect(modal(page).getByLabel('SKU')).toBeDisabled().catch(async () => expect(modal(page).getByLabel('SKU')).not.toBeEditable());
    await marcarSucursal(page, 'Her-Vaz');
    await modal(page).getByRole('button', { name: 'Guardar producto' }).click();
    await expect(page.locator('dialog[open]').last()).toContainText('Se darán de baja las existencias en: Her-Vaz');
    await aceptarConfirmacion(page, 'Sí, continuar');
    await esperarToast(page, TOAST_PRODUCTO);
    const fila = page.locator('main tr, main article').filter({ hasText: 'QA-2001' }).first();
    await expect(fila).not.toContainText('Her-Vaz');
  });

  await test.step('movimientos Salida "Baja en sucursal (desde edición)" en Her-Vaz por 1 + 3 pares', async () => {
    const { movimientos } = await (await page.request.get('/api/v1/movimientos?tipo=Salida')).json();
    const bajas = movimientos.filter((m) => m.sku === 'QA-2001' && m.motivo === 'Baja en sucursal (desde edición)');
    expect(bajas.map((m) => [m.talla, m.pares, m.sucursalId]).sort()).toEqual([[25, 1, SUC['Her-Vaz']], [27, 3, SUC['Her-Vaz']]]);
    const altas = (await (await page.request.get('/api/v1/movimientos?tipo=Entrada')).json()).movimientos.filter((m) => m.sku === 'QA-2001');
    expect(altas.every((m) => m.motivo === 'Alta / entrada de mercancía')).toBe(true);
    expect(altas).toHaveLength(4);
    await page.goto('/catalogo?buscar=QA-2001');
    await expect(page.locator('main article:visible [data-dd-chip-sucursal]')).toHaveText(['Don David']);
  });
});

test('E10 · F5: vacío muestra todos los errores; talla 17/36 rechazadas, 18/35 aceptadas; SKU existente suma', async ({ page }) => {
  await entrar(page, srv, 'admin');
  await page.goto('/panel/inventario');
  await page.getByRole('button', { name: 'Agregar producto' }).first().click();
  const m = modal(page);
  await m.getByRole('button', { name: 'Guardar producto' }).click();
  for (const campo of ['sku', 'nombre', 'marca', 'categoria', 'genero', 'precio']) {
    await expect(m.locator(`[data-dd-error-de="${campo}"]`), `error en ${campo}`).not.toHaveText('');
  }
  await expect(m.locator('[data-dd-error-de="sucursales"]')).toHaveText('Marca al menos una sucursal donde existe el producto.');
  await expect(m.locator('.dd-resumen-errores')).toBeVisible();

  await datosGenerales(page, { sku: 'QA-2002', nombre: 'Tenis QA Límites', precio: '0' });
  await m.getByRole('button', { name: 'Guardar producto' }).click();
  await expect(m.locator('[data-dd-error-de="precio"]')).not.toHaveText('');
  await m.getByLabel('Precio de venta ($)').fill('799.50');
  await marcarSucursal(page, 'Don David');
  for (const talla of ['17', '36']) {
    await page.locator('#dd-talla-0').fill(talla);
    await page.locator(`#dd-pares-0-${SUC['Don David']}`).fill('1');
    await m.getByRole('button', { name: 'Guardar producto' }).click();
    await expect(m.getByText('Cada talla debe ser un número entre 18 y 35.').first()).toBeVisible();
    await expect(m.getByLabel('Nombre del modelo')).toHaveValue('Tenis QA Límites');
  }
  await page.locator('#dd-talla-0').fill('18');
  await m.getByRole('button', { name: 'Agregar talla' }).click();
  await page.locator('#dd-talla-1').fill('35');
  await page.locator(`#dd-pares-1-${SUC['Don David']}`).fill('2');
  await m.getByRole('button', { name: 'Guardar producto' }).click();
  await esperarToast(page, TOAST_PRODUCTO);

  await test.step('agregar un SKU existente pide confirmar y SUMA pares', async () => {
    await page.getByRole('button', { name: 'Agregar producto' }).first().click();
    await datosGenerales(page, { sku: 'QA-2002', nombre: 'Otro nombre' });
    await marcarSucursal(page, 'Don David');
    await page.locator('#dd-talla-0').fill('18');
    await page.locator(`#dd-pares-0-${SUC['Don David']}`).fill('4');
    await m.getByRole('button', { name: 'Guardar producto' }).click();
    await expect(page.locator('dialog[open]').last()).toContainText('El SKU QA-2002 ya existe (Tenis QA Límites). Los pares que escribiste se SUMARÁN a sus existencias actuales. ¿Continuar?');
    await aceptarConfirmacion(page, 'Sí, sumar pares');
    // El toast del alta anterior puede seguir visible con el mismo texto: se espera la suma en la API.
    await esperarToast(page, TOAST_PRODUCTO);
    const paresT18 = async () => {
      const { productos } = await (await page.request.get('/api/v1/productos?buscar=QA-2002')).json();
      return productos[0].existencias.find((e) => e.sucursalId === SUC['Don David']).tallas.find((t) => t.talla === 18).pares;
    };
    await expect.poll(paresT18).toBe(5);
    const { productos } = await (await page.request.get('/api/v1/productos?buscar=QA-2002')).json();
    expect(productos[0].nombre).toBe('Tenis QA Límites');
  });

  await test.step('Eliminar: confirmación y el modelo sigue en el catálogo como agotado', async () => {
    await page.getByRole('button', { name: 'Eliminar Tenis QA Límites' }).click();
    await expect(page.locator('dialog[open]').last()).toContainText('El modelo seguirá en el catálogo como agotado.');
    await aceptarConfirmacion(page, 'Dar de baja');
    await esperarToast(page, /dadas de baja/);
    await page.goto('/catalogo?buscar=QA-2002');
    await expect(page.locator('main article:visible')).toContainText('Agotado');
  });
});

// Regresión de D-001 (verificado): el toast de alta es exactamente "Producto guardado".
test('E10 · D-001 · el toast de éxito de K2 es "Producto guardado" (§10)', async ({ page }) => {
  await entrar(page, srv, 'admin');
  await page.goto('/panel/inventario');
  await page.getByRole('button', { name: 'Agregar producto' }).first().click();
  await datosGenerales(page, { sku: 'QA-2009', nombre: 'Toast QA' });
  await marcarSucursal(page, 'Don David');
  await page.locator('#dd-talla-0').fill('25');
  await page.locator(`#dd-pares-0-${SUC['Don David']}`).fill('1');
  await modal(page).getByRole('button', { name: 'Guardar producto' }).click();
  // Solo el texto del aviso (.dd-toast__texto): el toast completo también contiene los nombres de los íconos.
  await expect(page.locator('.dd-toast .dd-toast__texto').filter({ hasText: /^\s*Producto guardado\s*$/ }).first()).toBeVisible({ timeout: 4000 });
});
