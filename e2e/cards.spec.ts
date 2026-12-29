import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';

test('conecta resúmenes de tarjeta con Planificar a partir de un gasto nuevo o existente', async ({ page, request }) => {
  const recipient = randomUUID() + '@example.test';
  const registration = await request.post('/api/auth/register', {
    headers: { Origin: 'http://localhost:3101', 'X-Colchon-Request': '1' },
    data: { email: recipient, name: 'Alex', password: 'Synthetic-cards-2026' },
  });
  expect(registration.ok()).toBe(true);
  await page.goto('/');
  await page.getByRole('button', { name: 'Creá tu cuenta' }).click();
  await page.getByLabel('Nombre', { exact: true }).fill('Agus');
  await page.getByLabel('Correo electrónico').fill(randomUUID() + '@example.test');
  await page.getByLabel('Contraseña').fill('Synthetic-cards-2026');
  await page.getByRole('button', { name: 'Crear cuenta' }).click();

  const navigation = page.getByRole('navigation', { name: 'Principal' });
  await navigation.getByRole('link', { name: 'Cuentas' }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('link', { name: 'Tarjetas', exact: true }).click();
  await page.getByRole('button', { name: 'Nueva tarjeta' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Nombre', { exact: true }).fill('Mi tarjeta');
  await dialog.getByLabel('Descripción de la tarjeta').fill('Uso privado para el hogar');
  await dialog.getByLabel('Últimos cuatro dígitos').fill('1234');
  await dialog.getByLabel('Día de cierre').fill('20');
  await dialog.getByLabel('Día de vencimiento').fill('25');
  await dialog.getByRole('button', { name: 'Guardar tarjeta' }).click();

  const card = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Mi tarjeta', exact: true }) });
  await expect(card.getByText('Día 20')).toBeVisible();
  await expect(card.getByText('Uso privado para el hogar')).toBeVisible();
  await card.getByRole('button', { name: 'Editar Mi tarjeta' }).click();
  await expect(dialog.getByLabel('Descripción de la tarjeta')).toHaveValue('Uso privado para el hogar');
  await dialog.getByLabel('Descripción de la tarjeta').fill('Nota actualizada de la tarjeta');
  await dialog.getByRole('button', { name: 'Guardar tarjeta' }).click();
  await expect(card.getByText('Nota actualizada de la tarjeta')).toBeVisible();
  await card.getByRole('button', { name: 'Planificar resumen' }).click();
  await dialog.getByLabel('Importe total ARS').fill('16500');
  await dialog.getByLabel('Descripción del resumen').fill('Compras del mes');
  await dialog.getByLabel('Dividir este gasto').check();
  await dialog.getByLabel('Cómo se divide').selectOption('CUSTOM');
  await dialog.getByLabel('Cuánto paga la otra persona').fill('8500');
  await expect(dialog.getByLabel('Cuánto pago yo')).toHaveValue('16500');
  await dialog.getByRole('button', { name: 'Agregar a Planificar' }).click();
  await expect(card.getByText('$25.000')).toBeVisible();
  await expect(card.getByRole('button', { name: 'Planificar resumen' })).toHaveCount(0);
  await card.getByRole('button', { name: 'Compartir resumen' }).click();
  await dialog.getByLabel('Correo de su cuenta de Colchón').fill(recipient);
  await dialog.getByRole('button', { name: 'Enviar invitación' }).click();
  await expect(card.getByText('Invitación pendiente', { exact: true })).toBeVisible();

  await card.getByRole('link', { name: 'Ver en Planificar' }).click();
  const plan = page.locator('.payment-card-highlighted');
  await expect(plan.getByRole('heading', { name: 'Resumen de Mi tarjeta' })).toBeVisible();
  await expect(plan.getByText('Resumen de tarjeta', { exact: true })).toBeVisible();
  await plan.getByRole('button', { name: 'Registrar pago de Resumen de Mi tarjeta' }).click();
  await dialog.getByLabel('Categoría', { exact: true }).selectOption({ label: 'Hogar' });
  await dialog.getByRole('button', { name: 'Confirmar pago' }).click();
  await expect(page.getByText('Pagado', { exact: true })).toBeVisible();

  await navigation.getByRole('link', { name: 'Cuentas' }).click();
  await page.getByRole('link', { name: 'Tarjetas', exact: true }).click();
  await expect(card.getByText('Tu parte pagada', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Mes siguiente' }).click();
  await card.getByRole('button', { name: 'Vincular gasto existente' }).click();
  await dialog.getByRole('button', { name: 'Mes anterior' }).click();
  await expect(dialog.getByText('disponibles para vincular', { exact: false })).toBeVisible();
  await dialog.getByRole('button', { name: 'Cerrar', exact: true }).click();

  await navigation.getByRole('link', { name: 'Planificar' }).click();
  await page.getByRole('button', { name: 'Mes siguiente' }).click();
  await page.getByRole('button', { name: 'Planificar gasto' }).click();
  await dialog.getByLabel('Qué tenés que pagar').fill('Pago que ya tenía');
  await dialog.getByLabel('Importe total').fill('33000');
  await dialog.getByRole('button', { name: 'Guardar gasto planificado' }).click();
  await expect(page.getByRole('heading', { name: 'Pago que ya tenía', exact: true })).toBeVisible();

  await navigation.getByRole('link', { name: 'Cuentas' }).click();
  await page.getByRole('link', { name: 'Tarjetas', exact: true }).click();
  await page.getByRole('button', { name: 'Mes siguiente' }).click();
  await card.getByRole('button', { name: 'Vincular gasto existente' }).click();
  const payments = dialog.getByLabel('Gasto planificado');
  await expect(payments.getByRole('option', { name: /Pago que ya tenía/ })).toBeAttached();
  const paymentId = await payments.getByRole('option', { name: /Pago que ya tenía/ }).getAttribute('value');
  await payments.selectOption(paymentId!);
  await dialog.getByRole('button', { name: 'Vincular al resumen' }).click();
  await card.getByRole('button', { name: 'Dividir resumen' }).click();
  await expect(dialog.getByLabel('Dividir este gasto')).toBeChecked();
  await dialog.getByRole('button', { name: 'Guardar gasto planificado' }).click();
  await expect(card.getByRole('button', { name: 'Compartir resumen' })).toBeVisible();
  await card.getByRole('link', { name: 'Ver en Planificar' }).click();
  await expect(plan.getByRole('heading', { name: 'Pago que ya tenía' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Pago que ya tenía', exact: true })).toHaveCount(1);
});
