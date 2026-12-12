import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';

test('elige y cambia el icono de una categoría y lo muestra en movimientos', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Creá tu cuenta' }).click();
  await page.getByLabel('Nombre', { exact: true }).fill('Agus');
  await page.getByLabel('Correo electrónico').fill(randomUUID() + '@example.test');
  await page.getByLabel('Contraseña').fill('Synthetic-categories-2026');
  await page.getByRole('button', { name: 'Crear cuenta' }).click();
  const navigation = page.getByRole('navigation', { name: 'Principal' });
  await navigation.getByRole('link', { name: 'Categorías' }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Nueva categoría' }).click();
  await page.getByLabel('Nombre', { exact: true }).fill('Hobbies');
  const dialog = page.getByRole('dialog');
  await dialog.getByText('Música', { exact: true }).click();
  await expect(dialog.getByRole('radio', { name: 'Música', exact: true })).toBeChecked();
  await dialog.getByRole('button', { name: 'Guardar', exact: true }).click();
  const card = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Hobbies', exact: true }) });
  await expect(card.locator('[data-icon="music"]')).toBeVisible();

  await page.getByRole('button', { name: 'Nuevo movimiento' }).click();
  await page.getByLabel('Importe ARS').fill('1000');
  await page.getByLabel('Categoría', { exact: true }).selectOption({ label: 'Hobbies' });
  await page.getByLabel('Descripción').fill('Compra de prueba');
  await page.getByRole('button', { name: 'Guardar movimiento' }).click();
  await expect(dialog).not.toBeVisible();

  await page.getByRole('button', { name: 'Cambiar icono de Hobbies' }).click();
  await expect(dialog.getByRole('radio', { name: 'Música', exact: true })).toBeChecked();
  await dialog.getByText('Regalos', { exact: true }).click();
  await dialog.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(card.locator('[data-icon="gift"]')).toBeVisible();
  await page.reload();
  await expect(card.locator('[data-icon="gift"]')).toBeVisible();

  await navigation.getByRole('link', { name: 'Movimientos' }).click();
  const movement = page.getByRole('button', { name: 'Editar Compra de prueba' });
  await expect(movement.locator('[data-icon="gift"]')).toBeVisible();
});
