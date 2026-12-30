import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';

test('desglosa los ingresos del mes por categoría y cuenta', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Creá tu cuenta' }).click();
  await page.getByLabel('Nombre', { exact: true }).fill('Agus');
  await page.getByLabel('Correo electrónico').fill(randomUUID() + '@example.test');
  await page.getByLabel('Contraseña').fill('Synthetic-accounts-2026');
  await page.getByRole('button', { name: 'Crear cuenta' }).click();
  const nav = page.getByRole('navigation', { name: 'Principal' });
  await nav.getByRole('link', { name: 'Reportes' }).click();
  await expect(page.getByText('Sin ingresos registrados en este mes.')).toBeVisible();
  for (const amount of ['25000', '5000']) {
    await page.getByRole('button', { name: 'Nuevo movimiento' }).click();
    await page.getByRole('button', { name: 'Ingreso', exact: true }).click();
    await page.getByLabel('Importe ARS').fill(amount);
    await page.getByLabel('Categoría', { exact: true }).selectOption({ label: 'Sueldo' });
    await page.getByLabel('Descripción').fill('Cobro ' + amount);
    await page.getByRole('button', { name: 'Guardar movimiento' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
  const detail = page.locator('details').filter({ hasText: 'Sueldo' });
  await expect(detail).toContainText('$30.000');
  await expect(detail).toContainText('2 ingresos');
  await expect(detail).toContainText('100 %');
  await detail.locator('summary').click();
  await expect(detail).toContainText('Cobro 25000');
  await expect(detail).toContainText('Cobro 5000');
  await expect(detail).toContainText('Efectivo');

  await page.getByRole('button', { name: 'Nuevo movimiento' }).click();
  await page.getByRole('button', { name: 'Gasto', exact: true }).click();
  await page.getByLabel('Importe ARS').fill('2000');
  await page.getByLabel('Descripción').fill('Compra sin clasificar');
  await page.getByRole('button', { name: 'Guardar movimiento' }).click();
  const uncategorized = page.locator('details').filter({ hasText: 'Sin categoría' });
  await expect(uncategorized).toContainText('$2.000');
  await uncategorized.locator('summary').click();
  await expect(uncategorized).toContainText('Compra sin clasificar');

  await page.getByLabel('Moneda del reporte').selectOption('USD');
  await expect(page.getByText('Sin ingresos registrados en este mes.')).toBeVisible();
});
