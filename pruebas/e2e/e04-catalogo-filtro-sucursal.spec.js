// Escenario 4 (§15): el catálogo filtrado por "Her-Vaz" resalta Her-Vaz en todas las tarjetas; la URL conserva
// los filtros y al recargar se restauran. También P2 (§8.1): conteo "n de m modelos", vacío y "Limpiar filtros".
import { test, expect, servidorPorArchivo, esCelular } from './soporte/comun.js';

servidorPorArchivo();

async function abrirFiltrosSiCelular(page) {
  if (esCelular(page)) {
    await page.locator('[data-dd-boton-filtros]').click();
    await expect(page.locator('#dd-filtros')).toBeVisible();
  }
}
async function cerrarFiltrosSiCelular(page) {
  if (esCelular(page)) await page.locator('[data-dd-ver-resultados]').click();
}

test('E04 · filtro por Her-Vaz: chip resaltado en todas las tarjetas, URL y recarga', async ({ page }) => {
  await page.goto('/catalogo');
  await expect(page.getByText('9 de 9 modelos')).toBeVisible();

  await abrirFiltrosSiCelular(page);
  await page.getByRole('group', { name: 'Disponible en sucursal (para apartar)' }).getByLabel('Her-Vaz').check();
  await cerrarFiltrosSiCelular(page);
  await expect(page).toHaveURL(/[?&]suc=Her-Vaz/);

  const verificar = async () => {
    const tarjetas = page.locator('main article:visible');
    const n = await tarjetas.count();
    expect(n).toBeGreaterThan(0);
    await expect(page.getByText(new RegExp(`^${n} de 9 modelos$`))).toBeVisible();
    for (let i = 0; i < n; i++) {
      const t = tarjetas.nth(i);
      const chip = t.locator('[data-dd-chip-sucursal="Her-Vaz"]');
      await expect(chip, `tarjeta ${i + 1} con chip Her-Vaz`).toHaveCount(1);
      await expect(chip).toHaveAttribute('aria-current', 'true');
      await expect(chip).toHaveClass(/dd-chip--resaltado/);
      // Los demás chips no se resaltan
      await expect(t.locator('[data-dd-chip-sucursal][aria-current="true"]')).toHaveCount(1);
      // El enlace principal de la tarjeta ya lleva la sucursal
      const href = await t.locator('a[href^="/producto/"]').first().getAttribute('href');
      expect(href).toContain('suc=Her-Vaz');
    }
    return n;
  };
  const antes = await verificar();
  expect(antes).toBe(6); // Her-Vaz tiene existencia de 6 modelos en la semilla

  await page.reload();
  await expect(page).toHaveURL(/[?&]suc=Her-Vaz/);
  await abrirFiltrosSiCelular(page);
  await expect(page.getByRole('group', { name: 'Disponible en sucursal (para apartar)' }).getByLabel('Her-Vaz')).toBeChecked();
  await cerrarFiltrosSiCelular(page);
  expect(await verificar()).toBe(antes);
});

test('E04 · filtros combinados en la URL, chips removibles, vacío y "Limpiar filtros"', async ({ page }) => {
  await page.goto('/catalogo?cat=Guarache&suc=Her-Vaz&tal=27&ord=precio-asc');
  await expect(page.getByText('1 de 9 modelos')).toBeVisible();
  await expect(page.locator('main article:visible h3')).toHaveText(['Guarache Clásico Tiras Cruzadas']);
  const activos = page.getByRole('list', { name: 'Filtros activos' });
  await expect(activos.getByRole('listitem')).toHaveCount(3);
  await expect(page.getByRole('combobox', { name: 'Ordenar' })).toHaveValue('precio-asc');

  await page.goto('/catalogo?buscar=zzzz-no-existe');
  await expect(page.getByText('Ningún modelo cumple todos los filtros')).toBeVisible();
  await expect(page.getByText('Quita alguno de los filtros activos o límpialos todos.')).toBeVisible();
  await page.getByRole('link', { name: 'Limpiar filtros' }).or(page.getByRole('button', { name: 'Limpiar filtros' })).first().click();
  await expect(page.getByText('9 de 9 modelos')).toBeVisible();
});
