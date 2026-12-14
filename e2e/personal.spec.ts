import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';

test('registra ingresos y gastos y conserva los movimientos al volver a ingresar', async ({ page }) => {
  const email = randomUUID() + '@example.test';
  const password = 'Synthetic-playwright-2026';
  await page.goto('/');
  await page.getByRole('button', { name: 'Creá tu cuenta' }).click();
  await page.getByLabel('Nombre', { exact: true }).fill('Agus');
  await page.getByLabel('Correo electrónico').fill(email);
  await page.getByLabel('Contraseña').fill(password);
  await page.getByRole('button', { name: 'Crear cuenta' }).click();
  await expect(page.getByRole('heading', { name: 'Hola, Agus' })).toBeVisible();

  const desktop = page.viewportSize()!;
  const quickActions = page.getByRole('region', { name: 'Carga rápida' });
  const balance = page.locator('.balance-card');
  await expect(balance).toBeVisible();
  const desktopBalance = await balance.boundingBox();
  const desktopActions = await quickActions.boundingBox();
  expect(desktopActions!.x).toBeGreaterThanOrEqual(desktopBalance!.x + desktopBalance!.width);
  expect(desktopActions!.y).toBe(desktopBalance!.y);
  expect(desktopActions!.width).toBeCloseTo(desktopBalance!.width);
  expect(desktopActions!.height).toBeCloseTo(desktopBalance!.height);
  const recent = await page.locator('.details-grid > .panel').boundingBox();
  const desktopStats = await page.locator('.side-stack > .stats-grid:first-child').boundingBox();
  expect(desktopStats!.x).toBeCloseTo(desktopActions!.x);
  expect(desktopStats!.y).toBeCloseTo(recent!.y);
  expect(desktopStats!.y).toBeGreaterThan(desktopBalance!.y + desktopBalance!.height);

  await page.setViewportSize({ width: 390, height: 667 });
  const mobileBalance = await balance.boundingBox();
  const mobileActions = await quickActions.boundingBox();
  expect(mobileActions!.y).toBeGreaterThanOrEqual(mobileBalance!.y + mobileBalance!.height);
  await quickActions.getByRole('button', { name: 'Registrar ingreso' }).click();
  await page.setViewportSize(desktop);
  await page.getByLabel('Importe ARS').fill('25000');
  await page.getByLabel('Categoría', { exact: true }).selectOption({ label: 'Sueldo' });
  await page.getByLabel('Descripción').fill('Ingreso de prueba');
  await page.getByRole('button', { name: 'Guardar movimiento' }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();

  await page.getByRole('button', { name: 'Registrar gasto' }).click();
  await page.getByLabel('Importe ARS').fill('12500');
  await page.getByLabel('Categoría', { exact: true }).selectOption({ label: 'Supermercado' });
  await page.getByLabel('Descripción').fill('Compra de prueba');
  await page.getByRole('button', { name: 'Guardar movimiento' }).click();
  await expect(page.getByRole('button', { name: 'Editar Compra de prueba' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Editar Ingreso de prueba' })).toBeVisible();

  const month = page.getByLabel('Mes del panel');
  const year = page.getByLabel('Año del panel');
  const originalMonth = await month.inputValue();
  const originalYear = await year.inputValue();
  await page.getByRole('button', { name: 'Mes anterior' }).click();
  await expect(page.getByText('Todavía no hay movimientos')).toBeVisible();
  await page.getByRole('button', { name: 'Este mes' }).click();
  await expect(month).toHaveValue(originalMonth);
  await expect(year).toHaveValue(originalYear);
  await expect(page.getByRole('button', { name: 'Editar Compra de prueba' })).toBeVisible();

  await page.getByRole('button', { name: 'Salir' }).click();
  await page.getByLabel('Correo electrónico').fill(email);
  await page.getByLabel('Contraseña').fill(password);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await page.getByRole('link', { name: 'Movimientos', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Editar Compra de prueba' })).toBeVisible();

  await page.setViewportSize({ width: 320, height: 720 });
  await expect(page.getByLabel('Mes de movimientos')).toHaveValue(originalMonth);
  await expect(page.getByLabel('Año de movimientos')).toHaveValue(originalYear);
  await page.getByRole('button', { name: 'Mes anterior' }).click();
  await expect(page.getByText('No hay movimientos', { exact: true })).toBeVisible();
  const monthControl = await page.getByLabel('Mes de movimientos').boundingBox();
  const nextMonth = await page.getByRole('button', { name: 'Mes siguiente' }).boundingBox();
  expect(nextMonth!.x + nextMonth!.width).toBeLessThanOrEqual(320);
  expect(nextMonth!.y).toBeLessThan(monthControl!.y + monthControl!.height);
  expect(nextMonth!.height).toBeGreaterThanOrEqual(44);
  await page.getByRole('button', { name: 'Todos los meses' }).click();
  await expect(page.getByRole('button', { name: 'Editar Compra de prueba' })).toBeVisible();
  await page.getByRole('button', { name: 'Este mes' }).click();
  await expect(page.getByRole('button', { name: 'Todos los meses' })).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByRole('button', { name: 'Editar Compra de prueba' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Nuevo movimiento' })).toBeVisible();
  await page.getByRole('button', { name: 'Editar Compra de prueba' }).click();
  await page.getByRole('button', { name: 'Eliminar', exact: true }).click();
  await page.getByRole('button', { name: 'Eliminar movimiento' }).click();
  await expect(page.getByRole('button', { name: 'Editar Compra de prueba' })).toHaveCount(0);
});
