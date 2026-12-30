import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';

test('planifica la mitad del alquiler, ve su aviso y registra el pago', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Creá tu cuenta' }).click();
  await page.getByLabel('Nombre', { exact: true }).fill('Agus');
  await page.getByLabel('Correo electrónico').fill(randomUUID() + '@example.test');
  await page.getByLabel('Contraseña').fill('Synthetic-planning-2026');
  await page.getByRole('button', { name: 'Crear cuenta' }).click();
  await expect(page.getByRole('heading', { name: 'Hola, Agus' })).toBeVisible();
  const nav = page.getByRole('navigation', { name: 'Principal' });
  await nav.getByRole('link', { name: 'Cuentas' }).click();
  await page.getByRole('button', { name: 'Editar cuenta Efectivo' }).click();
  await page.getByLabel('Saldo inicial').fill('125000');
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: 'Nueva cuenta' }).click();
  await page.getByLabel('Nombre', { exact: true }).fill('Ahorros');
  await page.getByLabel('Saldo inicial').fill('300000');
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Ahorros', exact: true })).toBeVisible();
  await nav.getByRole('link', { name: 'Planificar' }).click();
  await page.getByRole('button', { name: 'Planificar gasto' }).click();
  await page.getByLabel('Qué tenés que pagar').fill('Alquiler');
  await page.getByLabel('Importe total').fill('850000');
  await page.getByLabel('Dividir este gasto').check();
  await page.getByLabel('Con quién').fill('Alex');
  await page.getByRole('button', { name: 'Guardar gasto planificado' }).click();
  await expect(page.getByRole('group', { name: 'Alex' }).getByText('$425.000', { exact: true })).toBeVisible();

  await nav.getByRole('link', { name: 'Inicio' }).click();
  const alerts = page.locator('.planning-notices');
  await expect(alerts.getByRole('link', { name: /Alquiler/ })).toBeVisible();
  await expect(page.getByText('Todavía no hay movimientos')).toBeVisible();
  await page.getByRole('button', { name: 'Nuevo movimiento' }).click();
  await page.getByRole('button', { name: 'Transferencia', exact: true }).click();
  await page.getByLabel('Cuenta de origen').selectOption({ label: 'Efectivo · ARS' });
  await page.getByLabel('Cuenta de destino').selectOption({ label: 'Ahorros · ARS' });
  await page.getByLabel('Importe ARS').fill('125000');
  await page.getByLabel('Descripción').fill('Separé para alquiler');
  await page.getByRole('button', { name: 'Guardar movimiento' }).click();
  await expect(page.getByRole('button', { name: 'Editar Separé para alquiler' })).toBeVisible();
  await alerts.getByRole('link', { name: /Alquiler/ }).click();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Reservar plata de Alquiler' }).click();
  await page.getByRole('dialog').getByLabel('Cuenta', { exact: true }).selectOption({ label: 'Ahorros' });
  await page.getByLabel('Importe a reservar').fill('125000');
  const transfers = page.getByLabel('Vincular transferencia');
  const matchingTransfer = transfers.getByRole('option', { name: /Separé para alquiler/ });
  await expect(matchingTransfer).toHaveCount(1);
  await transfers.selectOption(await matchingTransfer.getAttribute('value') ?? '');
  await page.getByRole('button', { name: 'Guardar reserva' }).click();
  await expect(page.getByText('Reservado $125.000 en Ahorros', { exact: true })).toBeVisible();
  await nav.getByRole('link', { name: 'Inicio' }).click();
  await expect(page.getByText('Disponible para gastar $300.000')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Editar Separé para alquiler' })).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Ver pago Alquiler' })).toHaveCount(0);
  await alerts.getByRole('link', { name: /Alquiler/ }).click();

  await page.getByRole('button', { name: 'Registrar pago de Alquiler' }).click();
  await expect(page.getByLabel('Categoría', { exact: true })).toHaveValue('');
  await expect(page.getByLabel('Cuenta', { exact: true }).locator('option:checked')).toHaveText('Ahorros');
  await page.getByLabel('Importe de este pago').fill('100000');
  await page.getByRole('button', { name: 'Confirmar pago' }).click();
  const myPart = page.getByRole('group', { name: 'Mi parte' });
  await expect(myPart.getByText('Pago parcial', { exact: true })).toBeVisible();
  await expect(myPart.getByText('Pagado $100.000 · Falta $325.000')).toBeVisible();
  await expect(myPart.getByText('Reservado $25.000 en Ahorros')).toBeVisible();
  await page.getByRole('button', { name: 'Registrar pago de Alquiler' }).click();
  await page.getByLabel('Categoría', { exact: true }).selectOption({ label: 'Hogar' });
  await page.getByRole('button', { name: 'Confirmar pago' }).click();
  await expect(page.getByText('Pagado', { exact: true })).toBeVisible();
  await expect(page.getByText('Reservado $25.000 en Ahorros')).toHaveCount(0);
  const list = page.getByRole('group', { name: 'Filtrar gastos del mes' });
  const mine = page.getByRole('group', { name: 'Mi parte' });
  const other = page.getByRole('group', { name: 'Alex' });
  await expect(other.getByText('Pendiente', { exact: true })).toBeVisible();
  await list.getByRole('button', { name: 'Pagados', exact: true }).click();
  await expect(page.getByText('No hay gastos con ese estado')).toBeVisible();
  await list.getByRole('button', { name: 'Pendientes', exact: true }).click();
  await page.getByRole('button', { name: 'Marcar otra parte como pagada de Alquiler' }).click();
  await page.getByLabel('Estado del pago').selectOption('partial');
  await page.getByLabel('Importe pagado hasta ahora').fill('200000');
  await page.getByRole('button', { name: 'Guardar estado' }).click();
  await expect(other.getByText('Pagado $200.000 · Falta $225.000')).toBeVisible();
  await page.getByRole('button', { name: 'Cambiar estado de la otra parte de Alquiler' }).click();
  await page.getByLabel('Estado del pago').selectOption('paid');
  await page.getByRole('button', { name: 'Guardar estado' }).click();
  await expect(page.getByText('No hay gastos con ese estado')).toBeVisible();
  await list.getByRole('button', { name: 'Pagados', exact: true }).click();
  await expect(mine.getByText('Pagado', { exact: true })).toBeVisible();
  await expect(other.getByText('Pagado', { exact: true })).toBeVisible();
  const card = page.locator('.planned-payment-card').first();
  expect(await card.evaluate(element => element.scrollWidth)).toBeLessThanOrEqual(await card.evaluate(element => element.clientWidth));

  await nav.getByRole('link', { name: 'Inicio' }).click();
  await expect(alerts.getByText('No tenés vencimientos para recordar hoy.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ver pago Alquiler' })).toHaveCount(2);
  await expect(page.getByRole('article').filter({ hasText: 'Gastos generales' }).locator('strong')).toHaveText('$0');
  await expect(page.getByRole('article').filter({ hasText: 'Pagos planificados' }).locator('strong')).toHaveText('$425.000');

  await page.getByRole('link', { name: 'Ver reporte' }).click();
  await expect(page.getByRole('article').filter({ hasText: 'Pagos planificados' }).locator('strong')).toHaveText('$425.000');
  await expect(page.getByText('Sin gastos registrados en este mes.')).toBeVisible();

  await nav.getByRole('link', { name: 'Movimientos' }).click();
  await page.getByLabel('Tipo').selectOption({ label: 'Gastos generales' });
  await expect(page.getByText('No hay movimientos', { exact: true })).toBeVisible();
  await page.getByLabel('Tipo').selectOption({ label: 'Pagos planificados' });
  await expect(page.getByRole('button', { name: 'Ver pago Alquiler' })).toHaveCount(2);

  await nav.getByRole('link', { name: 'Planificar' }).click();
  await page.getByRole('button', { name: 'Planificar gasto' }).click();
  await page.getByLabel('Qué tenés que pagar').fill('Servicio propio');
  await page.getByLabel('Importe total').fill('50000');
  await page.getByRole('button', { name: 'Guardar gasto planificado' }).click();
  const summary = page.getByRole('region', { name: 'Resumen de planificación' });
  await expect(summary.getByRole('article').filter({ hasText: 'Total del mes' })).toContainText('$900.000');
  await expect(summary.getByRole('article').filter({ hasText: 'Mi total' })).toContainText('$475.000');
  await expect(summary.getByRole('article').filter({ hasText: 'Parte de los demás' })).toContainText('$425.000');
  await expect(summary.getByRole('article').filter({ hasText: 'Me falta pagar' }).locator('strong')).toContainText('$50.000');

  await page.getByRole('button', { name: 'Duplicar al mes siguiente Alquiler' }).click();
  const copy = page.getByRole('dialog');
  await expect(copy.getByLabel('Importe total')).toHaveValue('850000,00');
  await expect(copy.getByLabel('Con quién')).toHaveValue('Alex');
  await copy.getByLabel('Importe total').fill('920000');
  const due = await copy.getByLabel('Fecha de vencimiento').inputValue();
  await copy.getByRole('button', { name: 'Guardar gasto planificado' }).click();
  await expect(page).toHaveURL(new RegExp('mes=' + due.slice(0, 7)));
  await expect(summary.getByRole('article').filter({ hasText: 'Me falta pagar' }).locator('strong')).toHaveText('$460.000');
  await expect(page.getByRole('button', { name: 'Registrar pago de Alquiler' })).toBeVisible();
});

test('navega entre meses e invita a otra cuenta a ver su mitad', async ({ page, browser }) => {
  const secondContext = await browser.newContext();
  const secondPage = await secondContext.newPage();
  const recipient = randomUUID() + '@example.test';

  async function register(target: typeof page, name: string, email: string) {
    await target.goto('/');
    await target.getByRole('button', { name: 'Creá tu cuenta' }).click();
    await target.getByLabel('Nombre', { exact: true }).fill(name);
    await target.getByLabel('Correo electrónico').fill(email);
    await target.getByLabel('Contraseña').fill('Synthetic-planning-2026');
    await target.getByRole('button', { name: 'Crear cuenta' }).click();
    await target.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Planificar' }).click();
  }

  try {
    await register(secondPage, 'Alex', recipient);
    await register(page, 'Agus', randomUUID() + '@example.test');
    const current = (await page.getByLabel('Año de planificación').inputValue()) + '-' + (await page.getByLabel('Mes de planificación').inputValue());
    async function expectMonth(target: typeof page, expected: string) {
      await expect(target.getByLabel('Año de planificación')).toHaveValue(expected.slice(0, 4));
      await expect(target.getByLabel('Mes de planificación')).toHaveValue(expected.slice(5));
    }
    await page.getByRole('button', { name: 'Mes siguiente' }).click();
    const nextMonth = new Date(current + '-01T00:00:00Z');
    nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1);
    const future = nextMonth.toISOString().slice(0, 7);
    await expectMonth(page, future);

    await page.getByRole('button', { name: 'Planificar gasto' }).click();
    await page.getByLabel('Qué tenés que pagar').fill('Internet compartido');
    await page.getByLabel('Descripción').fill('Plan de fibra y equipo');
    await page.getByLabel('Importe total').fill('6500');
    await page.getByLabel('Dividir este gasto').check();
    await page.getByLabel('Cómo se divide').selectOption('CUSTOM');
    await page.getByLabel('Cuánto paga la otra persona').fill('3500');
    await expect(page.getByLabel('Cuánto pago yo')).toHaveValue('6500');
    await page.getByLabel('Correo para invitar').fill(recipient);
    await page.getByRole('button', { name: 'Guardar gasto planificado' }).click();
    await expect(page.getByText('Plan de fibra y equipo')).toBeVisible();
    const sent = page.locator('.shared-planning');
    await expect(sent.getByRole('heading', { name: 'Compartidos por mí' })).toBeVisible();
    await expect(sent.getByText(/Invitación pendiente/)).toBeVisible();

    await secondPage.getByRole('button', { name: 'Actualizar compartidos' }).click();
    await secondPage.getByRole('button', { name: 'Aceptar Internet compartido' }).click();
    await expect(secondPage.getByText('Invitación aceptada.', { exact: true })).toBeVisible();
    await expectMonth(secondPage, future);
    const shared = secondPage.locator('.shared-planning');
    await expect(shared.getByText('Internet compartido', { exact: true })).toBeVisible();
    const recipientPart = shared.getByRole('group', { name: 'Mi parte' });
    const senderPart = shared.getByRole('group', { name: 'Agus' });
    await expect(shared.getByText('Plan de fibra y equipo')).toBeVisible();
    await secondPage.getByRole('button', { name: 'Mes anterior' }).click();
    await expectMonth(secondPage, current);
    await expect(shared.getByText('Plan de fibra y equipo')).toBeVisible();
    await expect(secondPage.getByLabel('Período de gastos compartidos')).toHaveCount(0);
    await expect(recipientPart.getByText(/3[.]?500/)).toBeVisible();
    await secondPage.getByRole('button', { name: 'Mes siguiente' }).click();
    const summary = secondPage.getByRole('region', { name: 'Resumen de planificación' });
    await expect(summary.getByRole('article').filter({ hasText: 'Total del mes' })).toContainText('$10.000');
    await expect(summary.getByRole('article').filter({ hasText: 'Mi total' })).toContainText('$3.500');
    await expect(summary.getByRole('article').filter({ hasText: 'Parte de los demás' })).toContainText('$6.500');
    await secondPage.getByRole('button', { name: 'Registrar mi pago de Internet compartido' }).click();
    await secondPage.getByLabel('Categoría', { exact: true }).selectOption({ label: 'Hogar' });
    await secondPage.getByRole('button', { name: 'Confirmar pago' }).click();
    await expect(summary.getByRole('article').filter({ hasText: 'Ya pagué' })).toContainText(/3[.]?500/);
    await expect(summary.getByRole('article').filter({ hasText: 'Me falta pagar' }).locator('strong')).toContainText('$0');
    await secondPage.getByRole('button', { name: 'Editar mis pagos de Internet compartido' }).click();
    await secondPage.getByRole('dialog').getByRole('button', { name: /Editar pago/ }).click();
    await secondPage.getByLabel('Importe de este pago').fill('2500');
    await secondPage.getByRole('button', { name: 'Guardar cambios' }).click();
    await expect(summary.getByRole('article').filter({ hasText: 'Me falta pagar' }).locator('strong')).toContainText(/1[.]?000/);
    await secondPage.getByRole('button', { name: 'Editar mis pagos de Internet compartido' }).click();
    await secondPage.getByRole('dialog').getByRole('button', { name: /Editar pago/ }).click();
    await secondPage.getByLabel('Importe de este pago').fill('3500');
    await secondPage.getByRole('button', { name: 'Guardar cambios' }).click();
    await expect(recipientPart.getByText('Pagado', { exact: true })).toBeVisible();
    await expect(senderPart.getByText('Pendiente', { exact: true })).toBeVisible();
    await page.reload();
    const other = page.getByRole('group', { name: 'Otra parte' });
    await expect(other.getByText('Pagado', { exact: true })).toBeVisible();
    await expect(page.getByRole('group', { name: 'Mi parte' }).getByText('Pendiente', { exact: true })).toBeVisible();
    const recipientNav = secondPage.getByRole('navigation', { name: 'Principal' });
    await recipientNav.getByRole('link', { name: 'Movimientos', exact: true }).click();
    await expect(secondPage.getByRole('button', { name: 'Ver pago Internet compartido' })).toContainText(/3[.]?500/);
    await recipientNav.getByRole('link', { name: 'Planificar', exact: true }).click();

    await page.getByRole('button', { name: 'Mes anterior' }).click();
    await expectMonth(page, current);
    await expect(page.getByRole('heading', { name: 'Internet compartido', exact: true })).toHaveCount(0);
    await page.getByLabel('Año de planificación').selectOption('2000');
    await expect(page.getByLabel('Año de planificación')).toHaveValue('2000');
    await expect(page.getByLabel('Meses con gastos planificados')).toHaveCount(0);
    await page.getByLabel('Año de planificación').selectOption(future.slice(0, 4));
    await page.getByLabel('Mes de planificación').selectOption(future.slice(5));
    await expectMonth(page, future);
    await page.getByRole('button', { name: 'Editar Internet compartido' }).click();
    await expect(page.getByLabel('Descripción')).toHaveValue('Plan de fibra y equipo');
    await expect(page.getByLabel('Cuánto pago yo')).toHaveValue('6500,00');
    await expect(page.getByLabel('Cuánto paga la otra persona')).toHaveValue('3500,00');
    await page.getByRole('button', { name: 'Cerrar', exact: true }).click();
    await page.getByRole('button', { name: 'Compartir Internet compartido' }).click();
    await page.getByRole('button', { name: 'Quitar acceso' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await secondPage.reload();
    await expect(shared.getByText('Todavía no tenés gastos compartidos ni invitaciones.')).toBeVisible();
  } finally {
    await secondContext.close();
  }
});
