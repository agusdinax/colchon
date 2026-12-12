import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';

test.use({ viewport: { width: 390, height: 664 }, isMobile: true, hasTouch: true });

test('la barra móvil queda al pie mientras se desplaza el contenido', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Creá tu cuenta' }).click();
  await page.getByLabel('Nombre', { exact: true }).fill('Agus');
  await page.getByLabel('Correo electrónico').fill(randomUUID() + '@example.test');
  await page.getByLabel('Contraseña').fill('Synthetic-mobile-2026');
  await page.getByRole('button', { name: 'Crear cuenta' }).click();

  const navigation = page.getByRole('navigation', { name: 'Principal' });
  await navigation.getByRole('link', { name: 'Mi perfil' }).click();
  await expect(page.getByRole('heading', { name: 'Mi perfil' })).toBeVisible();
  const workspace = page.locator('.workspace');
  const sidebar = page.locator('.sidebar');
  const add = page.getByRole('button', { name: 'Nuevo movimiento' });
  const metrics = () => sidebar.evaluate(element => {
    const bar = element.getBoundingClientRect();
    const button = element.querySelector('.mobile-add')!.getBoundingClientRect();
    return { barTop: bar.top, barBottom: bar.bottom, buttonBottom: button.bottom, viewportHeight: innerHeight };
  });

  const initial = await metrics();
  expect(initial.barBottom).toBeCloseTo(initial.viewportHeight, 0);
  expect(initial.buttonBottom).toBeLessThan(initial.barTop);
  await workspace.evaluate(element => { element.scrollTop = element.scrollHeight; });
  await expect.poll(() => workspace.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
  expect(await metrics()).toEqual(initial);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await expect(add).toBeInViewport();

  await navigation.getByRole('link', { name: 'Planificar' }).click();
  await expect(page.getByRole('heading', { name: 'Planificar' })).toBeVisible();
  await expect.poll(() => workspace.evaluate(element => element.scrollTop)).toBe(0);
  expect(await metrics()).toEqual(initial);

  await page.setViewportSize({ width: 390, height: 740 });
  const resized = await metrics();
  expect(resized.barBottom).toBeCloseTo(resized.viewportHeight, 0);
  expect(resized.buttonBottom).toBeLessThan(resized.barTop);
});
