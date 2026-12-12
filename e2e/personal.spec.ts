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

  await page.getByRole('button', { name: 'Registrar ingreso' }).click();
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

  await page.getByRole('button', { name: 'Salir' }).click();
  await page.getByLabel('Correo electrónico').fill(email);
  await page.getByLabel('Contraseña').fill(password);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await page.getByRole('link', { name: 'Movimientos', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Editar Compra de prueba' })).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole('button', { name: 'Nuevo movimiento' })).toBeVisible();
  await page.getByRole('button', { name: 'Editar Compra de prueba' }).click();
  await page.getByRole('button', { name: 'Eliminar', exact: true }).click();
  await page.getByRole('button', { name: 'Eliminar movimiento' }).click();
  await expect(page.getByRole('button', { name: 'Editar Compra de prueba' })).toHaveCount(0);
});
