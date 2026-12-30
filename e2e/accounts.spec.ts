import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';

test('actualiza el saldo de la cuenta y permite cambiar su icono', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Creá tu cuenta' }).click();
  await page.getByLabel('Nombre', { exact: true }).fill('Agus');
  await page.getByLabel('Correo electrónico').fill(randomUUID() + '@example.test');
  await page.getByLabel('Contraseña').fill('Synthetic-accounts-2026');
  await page.getByRole('button', { name: 'Crear cuenta' }).click();
  await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Cuentas' }).click();
  const card = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Efectivo' }) });
  const balance = card.locator('.account-card-balance');
  await expect(balance).toContainText('$0');

  await page.getByRole('button', { name: 'Nuevo movimiento' }).click();
  await page.getByRole('button', { name: 'Ingreso', exact: true }).click();
  await page.getByLabel('Importe ARS').fill('25000');
  await page.getByLabel('Categoría', { exact: true }).selectOption({ label: 'Sueldo' });
  await page.getByRole('button', { name: 'Guardar movimiento' }).click();
  await expect(balance).toContainText('$25.000');

  await page.getByRole('button', { name: 'Editar cuenta Efectivo' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByText('Ahorros', { exact: true }).click();
  await dialog.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(card.locator('[data-icon="piggy"]')).toBeVisible();
  await expect(balance).toContainText('$25.000');

  await page.getByRole('button', { name: 'Nuevo movimiento' }).click();
  await page.getByLabel('Importe ARS').fill('12500');
  await page.getByLabel('Categoría', { exact: true }).selectOption({ label: 'Supermercado' });
  await page.getByRole('button', { name: 'Guardar movimiento' }).click();
  await expect(balance).toContainText('$12.500');
  await page.reload();
  await expect(card.locator('[data-icon="piggy"]')).toBeVisible();
  await expect(balance).toContainText('$12.500');

  await page.getByRole('button', { name: 'Nueva cuenta' }).click();
  await dialog.getByLabel('Nombre', { exact: true }).fill('Banco de prueba');
  await dialog.locator('select[name="kind"]').selectOption('BANK');
  await dialog.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Banco de prueba' })).toBeVisible();

  await page.getByRole('button', { name: 'Nuevo movimiento' }).click();
  await page.getByLabel('Importe ARS').fill('2750');
  await page.getByLabel('Categoría', { exact: true }).selectOption({ label: 'Supermercado' });
  await page.getByLabel('Cuenta', { exact: true }).selectOption({ label: 'Banco de prueba · ARS' });
  await page.getByLabel('Descripción').fill('Compra desde banco');
  await page.getByRole('button', { name: 'Guardar movimiento' }).click();
  await expect(dialog).not.toBeVisible();

  const navigation = page.getByRole('navigation', { name: 'Principal' });
  await navigation.getByRole('link', { name: 'Movimientos' }).click();
  await expect(page.getByRole('button', { name: 'Editar Compra desde banco' })).toHaveAccessibleDescription('Desde Banco de prueba');
  await expect(page.getByRole('button', { name: 'Editar Sueldo' })).toHaveAccessibleDescription('Ingresó en Efectivo');
  await page.setViewportSize({ width: 390, height: 844 });
  await navigation.getByRole('link', { name: 'Inicio' }).click();
  await expect(page.getByRole('button', { name: 'Editar Compra desde banco' }).getByText('Desde Banco de prueba')).toBeVisible();

  await navigation.getByRole('link', { name: 'Cuentas' }).click();
  await page.getByRole('button', { name: 'Editar cuenta Banco de prueba' }).click();
  await dialog.getByLabel('Nombre', { exact: true }).fill('Banco nuevo');
  await dialog.getByLabel('Saldo inicial').fill('10000');
  await dialog.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByRole('article').filter({ hasText: 'Banco nuevo' })).toContainText('$7.250');
  await page.getByRole('button', { name: 'Editar cuenta Banco nuevo' }).click();
  await dialog.getByRole('button', { name: 'Eliminar cuenta' }).click();
  await dialog.getByRole('button', { name: 'Sí, eliminar cuenta' }).click();
  await expect(dialog.getByRole('alert')).toContainText('Hay movimientos');
  await dialog.getByRole('combobox').selectOption({ label: 'Efectivo · ARS' });
  await dialog.getByRole('button', { name: 'Trasladar movimientos y eliminar' }).click();
  await expect(balance).toContainText('$9.750');
  await expect(page.getByRole('heading', { name: 'Banco nuevo' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Nueva cuenta' }).click();
  await dialog.getByLabel('Nombre', { exact: true }).fill('Ahorros');
  await dialog.getByRole('button', { name: 'Guardar', exact: true }).click();
  const savings = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Ahorros', exact: true }) });
  await expect(savings).toBeVisible();

  await page.getByRole('button', { name: 'Transferir', exact: true }).click();
  await dialog.getByLabel('Cuenta de origen').selectOption({ label: 'Efectivo · ARS' });
  await dialog.getByLabel('Cuenta de destino').selectOption({ label: 'Ahorros · ARS' });
  await dialog.getByLabel('Importe ARS').fill('2500');
  await dialog.getByLabel('Descripción').fill('Guardar en ahorros');
  await dialog.getByRole('button', { name: 'Guardar movimiento' }).click();
  await expect(balance).toContainText('$7.250');
  await expect(savings.locator('.account-card-balance')).toContainText('$2.500');

  await navigation.getByRole('link', { name: 'Inicio' }).click();
  await expect(page.getByRole('article').filter({ hasText: 'Gastos generales' })).toContainText('$15.250');
  await expect(page.getByRole('article').filter({ hasText: 'Ingresos del mes' })).toContainText('$25.000');
  await navigation.getByRole('link', { name: 'Movimientos' }).click();
  await page.getByLabel('Tipo').selectOption({ label: 'Transferencias' });
  const transfer = page.getByRole('button', { name: 'Editar Guardar en ahorros' });
  await expect(transfer).toHaveAccessibleDescription('Desde Efectivo a Ahorros');
  await transfer.click();
  await dialog.getByLabel('Importe ARS').fill('3000');
  await dialog.getByRole('button', { name: 'Guardar movimiento' }).click();
  await expect(transfer).toContainText('$3.000');
});
