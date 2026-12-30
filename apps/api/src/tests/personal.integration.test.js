import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import mongoose from 'mongoose';
import { createApp } from '../app.js';
import { AuditLog, Session, models } from '../models/index.js';
import { dateInZone } from '../services/planning.js';

const uri = process.env.MONGODB_TEST_URI;
const skip = uri ? false : 'MONGODB_TEST_URI is required for MongoDB integration tests';

test('personal ledger performs real writes, isolates private data and revokes sessions', { skip }, async t => {
  if (!/\/colchon[-_]test[-_a-zA-Z0-9]*(\?|$)/.test(uri)) throw new Error('Use a disposable colchon-test database.');
  await mongoose.connect(uri, { dbName: 'colchon-test-' + randomUUID(), serverSelectionTimeoutMS: 5000 });
  t.after(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });
  await Promise.all(models.map(model => model.init()));
  const origin = 'http://localhost:5173';
  const server = createApp({ origin, production: false, testing: true, trustProxy: false }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const root = 'http://127.0.0.1:' + server.address().port + '/api';
  const request = (path, method = 'GET', data, cookie, override = {}) => fetch(root + path, {
    method, headers: { Origin: origin, 'X-Colchon-Request': '1', 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...override },
    body: data === undefined ? undefined : JSON.stringify(data)
  });
  const password = 'Synthetic-privacy-test-123';
  const firstUser = { name: 'Primera', email: 'first@example.test', password };
  const secondUser = { name: 'Segunda', email: 'second@example.test', password };
  const register = async user => {
    const response = await request('/auth/register', 'POST', user);
    assert.equal(response.status, 201);
    const cookie = response.headers.get('set-cookie');
    assert.match(cookie, /HttpOnly/);
    return cookie.split(';')[0];
  };
  const first = await register(firstUser);
  const second = await register(secondUser);
  const [account] = await (await request('/accounts', 'GET', undefined, first)).json();
  const categories = await (await request('/categories', 'GET', undefined, first)).json();
  const expense = categories.find(category => category.kind === 'EXPENSE');
  const income = categories.find(category => category.kind === 'INCOME');
  assert.equal(categories.find(item => item.name === 'Supermercado')?.icon, 'cart');
  const categoryResponse = await request('/categories', 'POST', { name: 'Mascotas', kind: 'EXPENSE', icon: 'pet' }, first);
  assert.equal(categoryResponse.status, 201);
  const ownCategory = await categoryResponse.json();
  assert.equal(ownCategory.icon, 'pet');
  const iconPath = '/categories/' + ownCategory.id;
  assert.equal((await request(iconPath, 'PATCH', { icon: 'gift' }, second)).status, 404);
  assert.equal((await request(iconPath, 'PATCH', { icon: 'unsupported' }, first)).status, 400);
  assert.equal((await request(iconPath, 'PATCH', { icon: 'gift', kind: 'INCOME' }, first)).status, 400);
  const changedCategory = await request(iconPath, 'PATCH', { icon: 'gift' }, first);
  assert.equal(changedCategory.status, 200);
  assert.deepEqual(await changedCategory.json(), { ...ownCategory, icon: 'gift' });

  const draft = { requestId: randomUUID(), kind: 'EXPENSE', accountId: account.id, categoryId: expense.id, date: '2026-12-02', amountMinor: 1250000, description: 'Fixture' };
  assert.equal((await request('/transactions', 'POST', draft, first, { Origin: 'https://example.test' })).status, 403);
  assert.equal((await request('/transactions', 'POST', draft, second)).status, 404);
  assert.equal((await request('/transactions', 'POST', { ...draft, accountId: { '$eq': account.id } }, first)).status, 400);

  const concurrent = await Promise.all(Array.from({ length: 4 }, () => request('/transactions', 'POST', draft, first)));
  assert.deepEqual(concurrent.map(response => response.status), [201, 201, 201, 201]);
  const saved = await Promise.all(concurrent.map(response => response.json()));
  assert.equal(new Set(saved.map(item => item.id)).size, 1);
  assert.equal(await AuditLog.countDocuments({ action: 'transactions:create' }), 1);
  assert.equal((await request('/transactions', 'POST', { ...draft, amountMinor: 1 }, first)).status, 409);
  const { requestId, ...change } = draft;
  assert.equal((await request('/transactions/' + saved[0].id, 'PATCH', change, second)).status, 404);
  assert.equal((await request('/transactions/' + saved[0].id, 'DELETE', undefined, second)).status, 404);
  assert.equal((await (await request('/transactions', 'GET', undefined, second)).json()).items.length, 0);
  assert.equal((await request('/transactions', 'POST', { ...draft, requestId: randomUUID(), kind: 'INCOME', categoryId: income.id, amountMinor: 2500000 }, first)).status, 201);
  const summary = await (await request('/dashboard?month=2026-12&currency=ARS', 'GET', undefined, first)).json();
  assert.equal(summary.balance, '1250000');
  assert.equal(summary.income, '2500000');
  assert.equal(summary.expense, '1250000');
  assert.deepEqual(summary.incomeByCategory, [{ categoryId: income.id, amount: '2500000', count: 1 }]);
  assert.deepEqual(summary.expensesByCategory, [{ categoryId: draft.categoryId, amount: '1250000', count: 1 }]);
  const balances = async cookie => (await request('/accounts/balances', 'GET', undefined, cookie)).json();
  assert.equal((await balances(first)).find(item => item.id === account.id).balance, '1250000');
  assert.equal((await balances(second))[0].balance, '0');
  const accountUpdate = '/accounts/' + account.id;
  assert.equal((await request(accountUpdate, 'PATCH', { icon: 'piggy' }, second)).status, 404);
  assert.equal((await request(accountUpdate, 'PATCH', { icon: 'invalid' }, first)).status, 400);
  assert.equal((await request(accountUpdate, 'PATCH', { icon: 'piggy' }, first)).status, 200);
  const foreignAccount = await request('/accounts', 'POST', {
    name: 'Otra moneda', kind: 'BANK', currency: 'USD', openingMinor: 12345, icon: 'bank'
  }, first);
  assert.equal(foreignAccount.status, 201);
  const usd = await foreignAccount.json();
  assert.equal((await request('/transactions', 'POST', {
    ...draft, requestId: randomUUID(), kind: 'INCOME', accountId: usd.id, categoryId: income.id, amountMinor: 10000
  }, first)).status, 201);
  const separate = await balances(first);
  assert.equal(separate.find(item => item.id === usd.id).balance, '22345');
  assert.equal(separate.find(item => item.id === account.id).balance, '1250000');
  assert.equal(separate.find(item => item.id === account.id).icon, 'piggy');
  assert.equal((await request('/transactions/' + saved[0].id, 'DELETE', undefined, first)).status, 204);
  const afterDelete = await (await request('/dashboard?month=2026-12&currency=ARS', 'GET', undefined, first)).json();
  assert.equal(afterDelete.balance, '2500000');
  assert.equal(afterDelete.recent.length, 1);
  assert.deepEqual(afterDelete.incomeByCategory, summary.incomeByCategory);
  assert.deepEqual(afterDelete.expensesByCategory, []);
  assert.equal((await balances(first)).find(item => item.id === account.id).balance, '2500000');

  const today = dateInZone('America/Argentina/Buenos_Aires');
  const month = today.slice(0, 7);
  const plan = {
    name: 'Alquiler compartido', currency: 'ARS', totalMinor: 85000001, shared: true,
    payWith: 'Fixture', dueDate: today, reminderDays: 3
  };
  const newPlan = await request('/planning/payments', 'POST', plan, first);
  assert.equal(newPlan.status, 201);
  const planned = await newPlan.json();
  assert.equal(planned.shareMinor, 42500001);
  assert.equal(planned.status, 'PENDING');
  assert.equal(planned.splitMode, 'EQUAL');
  assert.equal(planned.description, '');
  const customPlan = {
    ...plan, name: 'Gasto para un mes futuro', description: 'Expensas y cochera',
    dueDate: '2099-01-08', otherMinor: 2000000,
  };
  assert.equal((await request('/planning/payments', 'POST', { ...customPlan, otherMinor: plan.totalMinor }, first)).status, 400);
  assert.equal((await request('/planning/payments', 'POST', { ...customPlan, shared: false }, first)).status, 400);
  const customResult = await request('/planning/payments', 'POST', customPlan, first);
  assert.equal(customResult.status, 201);
  const custom = await customResult.json();
  assert.equal(custom.description, 'Expensas y cochera');
  assert.equal(custom.splitMode, 'CUSTOM');
  assert.equal(custom.shareMinor, customPlan.totalMinor - customPlan.otherMinor);
  let months = await (await request('/planning/months', 'GET', undefined, first)).json();
  assert.ok(months.some(entry => entry.month === '2099-01' && entry.currencies.includes('ARS')));
  months = await (await request('/planning/months', 'GET', undefined, second)).json();
  assert.deepEqual(months, []);
  const alertList = await (await request('/planning/alerts', 'GET', undefined, first)).json();
  assert.equal(alertList.items[0].id, planned.id);
  assert.equal((await (await request('/planning/alerts', 'GET', undefined, second)).json()).total, 0);
  const secondList = await (await request('/planning/payments?month=' + month, 'GET', undefined, second)).json();
  assert.deepEqual(secondList, []);
  const planPath = '/planning/payments/' + planned.id;
  assert.equal((await request(planPath, 'PATCH', plan, second)).status, 404);
  assert.equal((await request(planPath, 'DELETE', undefined, second)).status, 404);

  const sharePath = planPath + '/share';
  assert.equal((await request(sharePath, 'POST', { email: firstUser.email }, second)).status, 404);
  assert.equal((await request(sharePath, 'POST', { email: firstUser.email }, first)).status, 400);
  assert.equal((await request(sharePath, 'POST', { email: secondUser.email }, first)).status, 201);
  const sharedPath = '/planning/shared?month=' + month;
  const recipient = await (await request(sharedPath, 'GET', undefined, second)).json();
  assert.equal(recipient.invitations[0].name, plan.name);
  assert.equal(recipient.invitations[0].senderName, firstUser.name);
  assert.deepEqual(recipient.accepted, []);
  assert.equal(recipient.invitations[0].shareMinor, undefined);
  const responsePath = '/planning/shared/' + recipient.invitations[0].id + '/respond';
  const myPartPath = '/planning/shared/' + recipient.invitations[0].id + '/my-payment';
  const otherPartPath = planPath + '/other-payment';
  assert.equal((await request(myPartPath, 'PATCH', { date: today }, second)).status, 404);
  assert.equal((await request(responsePath, 'POST', { accept: true }, first)).status, 404);
  assert.equal((await request(responsePath, 'POST', { accept: true }, second)).status, 204);
  assert.equal((await request(planPath, 'PATCH', { ...plan, shared: false }, first)).status, 409);
  const accepted = await (await request(sharedPath, 'GET', undefined, second)).json();
  assert.deepEqual(accepted.invitations, []);
  assert.equal(accepted.accepted[0].shareMinor, 42500000);
  assert.equal(accepted.accepted[0].accountId, undefined);
  assert.equal(accepted.accepted[0].transactionId, undefined);
  assert.equal((await request(myPartPath, 'PATCH', { date: today }, first)).status, 404);
  assert.equal((await request(otherPartPath, 'PATCH', { date: today }, second)).status, 404);
  assert.equal((await request(myPartPath, 'PATCH', { date: today }, second)).status, 204);
  const paidPartView = await (await request(sharedPath, 'GET', undefined, second)).json();
  assert.equal(paidPartView.accepted[0].otherPaidDate, today);
  assert.equal(paidPartView.accepted[0].ownerStatus, 'PENDING');
  assert.equal((await request(planPath, 'PATCH', { ...plan, totalMinor: 90000000 }, first)).status, 409);
  assert.equal((await request(planPath, 'DELETE', undefined, first)).status, 409);
  assert.equal((await request(otherPartPath, 'PATCH', { date: null }, first)).status, 204);
  const corrected = await (await request(sharedPath, 'GET', undefined, second)).json();
  assert.equal(corrected.accepted[0].otherPaidDate, undefined);
  months = await (await request('/planning/months', 'GET', undefined, second)).json();
  assert.deepEqual(months, [{ month, currencies: ['ARS'] }]);
  const differentMonth = month === '2025-01' ? '2025-02' : '2025-01';
  assert.deepEqual((await (await request('/planning/shared?month=' + differentMonth, 'GET', undefined, second)).json()).accepted, []);
  assert.equal((await request(sharePath, 'DELETE', undefined, second)).status, 404);
  assert.equal((await request(sharePath, 'DELETE', undefined, first)).status, 204);
  assert.equal((await request(myPartPath, 'PATCH', { date: today }, second)).status, 404);
  assert.deepEqual((await (await request(sharedPath, 'GET', undefined, second)).json()).accepted, []);

  const beforePayment = await (await request('/transactions?month=' + month, 'GET', undefined, first)).json();
  assert.ok(beforePayment.items.every(item => item.description !== plan.name));
  const manualExpense = await request('/transactions', 'POST', {
    ...draft, requestId: randomUUID(), date: today,
  }, first);
  assert.equal(manualExpense.status, 201);
  const manual = await manualExpense.json();
  const uncategorizedExpense = await request('/transactions', 'POST', {
    ...draft, requestId: randomUUID(), date: today, categoryId: undefined, amountMinor: 2000,
  }, first);
  assert.equal(uncategorizedExpense.status, 201);
  const uncategorized = await uncategorizedExpense.json();
  assert.equal(uncategorized.categoryId, null);
  const uncategorizedPath = '/transactions/' + uncategorized.id;
  const expenseUpdate = { ...change, date: today, amountMinor: 2000 };
  const assigned = await request(uncategorizedPath, 'PATCH', expenseUpdate, first);
  assert.equal((await assigned.json()).categoryId, expense.id);
  const cleared = await request(uncategorizedPath, 'PATCH', { ...expenseUpdate, categoryId: null }, first);
  assert.equal((await cleared.json()).categoryId, null);
  const dashboardPath = '/dashboard?month=' + month + '&currency=ARS';
  const beforePaying = await (await request(dashboardPath, 'GET', undefined, first)).json();
  assert.equal(beforePaying.plannedPaid, '0');
  const actual = { accountId: account.id, categoryId: expense.id, date: today };
  assert.equal((await request(planPath + '/pay', 'POST', actual, second)).status, 404);
  const wrongCurrency = await request('/planning/payments', 'POST', { ...plan, currency: 'USD' }, first);
  const wrongPlan = await wrongCurrency.json();
  assert.equal((await request('/planning/payments/' + wrongPlan.id + '/pay', 'POST', actual, first)).status, 400);
  assert.equal((await request('/planning/payments/' + wrongPlan.id, 'DELETE', undefined, first)).status, 204);
  const paid = await Promise.all(Array.from({ length: 3 }, () => request(planPath + '/pay', 'POST', actual, first)));
  assert.deepEqual(paid.map(response => response.status), [200, 200, 200]);
  const afterPayment = await (await request('/transactions?month=' + month, 'GET', undefined, first)).json();
  const linked = afterPayment.items.filter(item => item.plannedPaymentId === planned.id);
  assert.equal(linked.length, 1);
  assert.equal(linked[0].amountMinor, 42500001);
  const afterPaying = await (await request(dashboardPath, 'GET', undefined, first)).json();
  assert.equal(afterPaying.plannedPaid, '42500001');
  assert.equal(afterPaying.expense, '1252000');
  assert.equal(afterPaying.balance, (BigInt(beforePaying.balance) - 42500001n).toString());
  assert.deepEqual(afterPaying.expensesByCategory, [
    { categoryId: expense.id, amount: '1250000', count: 1 },
    { categoryId: null, amount: '2000', count: 1 },
  ]);
  const categoryPath = '/transactions?month=' + month + '&kind=EXPENSE&categoryId=' + expense.id;
  const generalItems = await (await request(categoryPath + '&planned=false', 'GET', undefined, first)).json();
  const plannedItems = await (await request(categoryPath + '&planned=true', 'GET', undefined, first)).json();
  assert.deepEqual(generalItems.items.map(item => item.id), [manual.id]);
  assert.deepEqual(plannedItems.items, linked);
  const uncategorizedItems = await (await request('/transactions?month=' + month + '&kind=EXPENSE&planned=false&categoryId=none', 'GET', undefined, first)).json();
  assert.deepEqual(uncategorizedItems.items.map(item => item.id), [uncategorized.id]);
  assert.equal((await request('/transactions/' + linked[0].id, 'DELETE', undefined, first)).status, 409);
  assert.equal(await AuditLog.countDocuments({ action: 'planning:mark_paid' }), 1);
  assert.equal((await request(otherPartPath, 'PATCH', { date: today }, first)).status, 204);
  const afterBoth = await (await request('/planning/payments?month=' + month, 'GET', undefined, first)).json();
  const settled = afterBoth.find(item => item.id === planned.id);
  assert.equal(settled.status, 'PAID');
  assert.equal(settled.otherPaidDate, today);
  assert.equal((await (await request('/transactions?month=' + month, 'GET', undefined, first)).json()).items.filter(item => item.plannedPaymentId === planned.id).length, 1);
  assert.equal((await (await request('/planning/alerts', 'GET', undefined, first)).json()).total, 0);
  const editedPaidPlan = await request(planPath, 'PATCH', { ...plan, description: 'Vencimiento corregido' }, first);
  assert.equal(editedPaidPlan.status, 200);
  assert.equal((await editedPaidPlan.json()).description, 'Vencimiento corregido');
  assert.equal((await request(planPath, 'PATCH', { ...plan, totalMinor: plan.totalMinor + 1 }, first)).status, 409);

  const cardInput = {
    name: 'Tarjeta de prueba', description: 'Nota privada de la tarjeta', issuer: 'Emisor', lastFour: '1234', currency: 'ARS', closingDay: 20, dueDay: 28,
  };
  assert.equal((await request('/cards', 'POST', { ...cardInput, lastFour: '1234123412341234' }, first)).status, 400);
  const cardResponse = await request('/cards', 'POST', cardInput, first);
  assert.equal(cardResponse.status, 201);
  const card = await cardResponse.json();
  assert.equal(card.description, cardInput.description);
  const cardsPath = '/cards?month=' + month;
  const statementsPath = '/cards/' + card.id + '/statements';
  const statementInput = { statementMonth: month, totalMinor: 1000000, dueDate: today, description: '', reminderDays: 3 };
  assert.deepEqual(await (await request(cardsPath, 'GET', undefined, second)).json(), []);
  assert.equal((await request(statementsPath, 'POST', statementInput, second)).status, 404);
  assert.equal((await request('/cards/' + card.id, 'PATCH', {
    name: card.name, issuer: '', lastFour: '', closingDay: 1, dueDay: 10
  }, second)).status, 404);
  const startingBalance = (await balances(first)).find(item => item.id === account.id).balance;
  const concurrentStatements = await Promise.all(Array.from({ length: 3 }, () => request(statementsPath, 'POST', statementInput, first)));
  assert.deepEqual(concurrentStatements.map(response => response.status).sort(), [201, 409, 409]);
  const statement = await concurrentStatements.find(response => response.status === 201).json();
  assert.equal(statement.cardId, card.id);
  assert.equal(statement.statementMonth, month);
  assert.equal((await balances(first)).find(item => item.id === account.id).balance, startingBalance);
  assert.equal((await request('/planning/payments/' + statement.id + '/pay', 'POST', actual, first)).status, 200);
  const [cardWithPayment] = await (await request(cardsPath, 'GET', undefined, first)).json();
  assert.equal(cardWithPayment.statement.id, statement.id);
  assert.equal(cardWithPayment.statement.status, 'PAID');
  assert.equal((await balances(first)).find(item => item.id === account.id).balance, (BigInt(startingBalance) - 1000000n).toString());
  assert.equal((await request(statementsPath, 'POST', { statementMonth: '2099-01', paymentId: custom.id }, first)).status, 201);
  const [linkedCard] = await (await request('/cards?month=2099-01', 'GET', undefined, first)).json();
  assert.equal(linkedCard.statement.id, custom.id);
  assert.equal(linkedCard.statement.totalMinor, customPlan.totalMinor);
  assert.equal((await request(statementsPath, 'POST', { statementMonth: '2099-03', paymentId: custom.id }, first)).status, 409);

  const splitStatement = {
    ...statementInput, statementMonth: '2099-04', dueDate: '2099-04-14', description: 'Detalle visible del resumen',
    shared: true, payWith: '', otherMinor: 400000,
  };
  assert.equal((await request(statementsPath, 'POST', { ...splitStatement, otherMinor: splitStatement.totalMinor }, first)).status, 400);
  const splitResponse = await request(statementsPath, 'POST', splitStatement, first);
  assert.equal(splitResponse.status, 201);
  const splitCardPayment = await splitResponse.json();
  assert.equal(splitCardPayment.shareMinor, 600000);
  assert.equal((await request('/planning/payments/' + splitCardPayment.id + '/share', 'POST', { email: secondUser.email }, first)).status, 201);
  const [sharedCard] = await (await request('/cards?month=2099-04', 'GET', undefined, first)).json();
  assert.equal(sharedCard.statement.invitation.state, 'INVITED');
  const sharedCardPath = '/planning/shared?month=2099-04';
  const inviteToCard = (await (await request(sharedCardPath, 'GET', undefined, second)).json()).invitations.find(item => item.name === splitCardPayment.name);
  assert.equal(inviteToCard.description, undefined);
  assert.equal((await request('/planning/shared/' + inviteToCard.id + '/respond', 'POST', { accept: true }, second)).status, 204);
  const [acceptedCard] = (await (await request(sharedCardPath, 'GET', undefined, second)).json()).accepted;
  assert.equal(acceptedCard.description, splitStatement.description);
  assert.equal(acceptedCard.shareMinor, splitStatement.otherMinor);
  for (const privateKey of ['cardId', 'lastFour', 'issuer', 'cardDescription']) assert.equal(acceptedCard[privateKey], undefined);
  assert.ok(!JSON.stringify(acceptedCard).includes(cardInput.description));
  const partialPath = '/planning/payments/' + splitCardPayment.id + '/pay';
  const partial = { ...actual, amountMinor: 200000, requestId: randomUUID() };
  const beforePartial = (await balances(first)).find(item => item.id === account.id).balance;
  const [partA, partB] = await Promise.all([
    request(partialPath, 'POST', partial, first), request(partialPath, 'POST', partial, first),
  ]);
  for (const response of [partA, partB]) {
    assert.equal(response.status, 200);
    const payment = await response.json();
    assert.equal(payment.status, 'PENDING');
    assert.equal(payment.paidMinor, 200000);
  }
  assert.equal((await balances(first)).find(item => item.id === account.id).balance, (BigInt(beforePartial) - 200000n).toString());
  assert.equal((await request(partialPath, 'POST', { ...partial, amountMinor: 400001, requestId: randomUUID() }, first)).status, 400);
  const recipientPart = '/planning/shared/' + inviteToCard.id + '/my-payment';
  assert.equal((await request(recipientPart, 'PATCH', { date: today, amountMinor: 150000 }, second)).status, 204);
  const [withPartial] = (await (await request(sharedCardPath, 'GET', undefined, second)).json()).accepted;
  assert.equal(withPartial.otherPaidMinor, 150000);
  assert.equal(withPartial.ownerPaidMinor, 200000);
  const finishPartial = await request(partialPath, 'POST', { ...partial, amountMinor: 400000, requestId: randomUUID() }, first);
  assert.equal(finishPartial.status, 200);
  assert.equal((await finishPartial.json()).status, 'PAID');
  const recipientAccount = (await balances(second))[0];
  const recipientCategories = await (await request('/categories', 'GET', undefined, second)).json();
  const recipientExpense = recipientCategories.find(item => item.kind === 'EXPENSE');
  const recipientPayment = { accountId: recipientAccount.id, date: today, amountMinor: 150000, requestId: randomUUID() };
  const ledgerPath = '/planning/shared/' + inviteToCard.id + '/pay';
  const recipientSavings = await (await request('/accounts', 'POST', {
    name: 'Reserva personal', currency: 'ARS', kind: 'BANK', openingMinor: 400000,
  }, second)).json();
  const sharedReservePath = '/planning/shared/' + inviteToCard.id + '/reservation';
  assert.equal((await request(sharedReservePath, 'PUT', { accountId: recipientSavings.id, amountMinor: 350000 }, second)).status, 204);
  const [sharedReserved] = (await (await request(sharedCardPath, 'GET', undefined, second)).json()).accepted;
  assert.equal(sharedReserved.reservation.accountId, recipientSavings.id);
  assert.equal(sharedReserved.reservation.amountMinor, 350000);
  const ownerPlans = await (await request('/planning/payments?month=' + splitStatement.statementMonth, 'GET', undefined, first)).json();
  assert.equal(ownerPlans.find(item => item.id === splitCardPayment.id).reservation, undefined);
  assert.equal((await request(ledgerPath, 'POST', recipientPayment, first)).status, 404);
  assert.equal((await request(ledgerPath, 'POST', { ...recipientPayment, accountId: account.id }, second)).status, 404);
  const senderBefore = (await balances(first)).find(item => item.id === account.id).balance;
  assert.equal((await request(ledgerPath, 'POST', { ...recipientPayment, categoryId: null }, second)).status, 204);
  assert.equal((await request(ledgerPath, 'POST', recipientPayment, second)).status, 204);
  assert.equal((await balances(second))[0].balance, (BigInt(recipientAccount.balance) - 150000n).toString());
  assert.equal((await balances(first)).find(item => item.id === account.id).balance, senderBefore);
  const [receivedAfter] = (await (await request(sharedCardPath, 'GET', undefined, second)).json()).accepted;
  assert.equal(receivedAfter.otherPaidMinor, 150000);
  assert.equal(receivedAfter.otherLedgerPaidMinor, 150000);
  assert.equal(receivedAfter.reservation.amountMinor, 200000);
  assert.equal((await request('/planning/payments/' + splitCardPayment.id + '/other-payment', 'PATCH', { date: null }, first)).status, 409);
  const receiptsPath = '/planning/shared/' + inviteToCard.id + '/receipts';
  const [recipientReceipt] = await (await request(receiptsPath, 'GET', undefined, second)).json();
  assert.equal(recipientReceipt.amountMinor, 150000);
  assert.equal(recipientReceipt.categoryId, null);
  const receiptPath = receiptsPath + '/' + recipientReceipt.id;
  const correction = { accountId: recipientAccount.id, categoryId: recipientExpense.id, date: today, amountMinor: 100000 };
  assert.equal((await request(receiptPath, 'PATCH', correction, first)).status, 404);
  assert.equal((await request(receiptPath, 'PATCH', { ...correction, amountMinor: 400001 }, second)).status, 400);
  assert.equal((await request(receiptPath, 'PATCH', correction, second)).status, 204);
  const [correctedReceipt] = await (await request(receiptsPath, 'GET', undefined, second)).json();
  assert.equal(correctedReceipt.id, recipientReceipt.id);
  assert.equal(correctedReceipt.amountMinor, 100000);
  assert.equal(correctedReceipt.categoryId, recipientExpense.id);
  assert.equal((await request(receiptPath, 'PATCH', { ...correction, categoryId: null }, second)).status, 204);
  const [clearedReceipt] = await (await request(receiptsPath, 'GET', undefined, second)).json();
  assert.equal(clearedReceipt.categoryId, null);
  assert.equal((await balances(second))[0].balance, (BigInt(recipientAccount.balance) - 100000n).toString());
  const [correctedShared] = (await (await request(sharedCardPath, 'GET', undefined, second)).json()).accepted;
  assert.equal(correctedShared.otherPaidMinor, 100000);
  assert.equal((await request(sharedReservePath, 'DELETE', undefined, second)).status, 204);
  assert.equal((await balances(second)).find(item => item.id === recipientSavings.id).reserved, '0');
  const recipientConversion = receiptPath + '/reservation';
  assert.equal((await request(recipientConversion, 'POST', { accountId: recipientSavings.id }, first)).status, 404);
  assert.equal((await request(recipientConversion, 'POST', { accountId: recipientSavings.id }, second)).status, 204);
  const [sharedReopened] = (await (await request(sharedCardPath, 'GET', undefined, second)).json()).accepted;
  assert.equal(sharedReopened.ownerStatus, 'PAID');
  assert.equal(sharedReopened.otherLedgerPaidMinor, 0);
  assert.equal(sharedReopened.otherPaidMinor, 0);
  assert.equal(sharedReopened.reservation.amountMinor, 100000);
  assert.equal((await balances(second)).find(item => item.id === recipientAccount.id).balance, recipientAccount.balance);




  const destination = { name: 'Banco', kind: 'BANK', openingMinor: 400, currency: 'ARS', icon: 'bank' };
  const bank = await (await request('/accounts', 'POST', destination, first)).json();
  const bankPath = '/accounts/' + bank.id;
  const edited = await request(bankPath, 'PATCH', { ...destination, name: 'Banco nuevo', openingMinor: 700 }, first);
  assert.equal((await edited.json()).name, 'Banco nuevo');
  assert.equal((await request(bankPath, 'DELETE', undefined, second)).status, 404);
  assert.equal((await request(accountUpdate, 'PATCH', { ...destination, currency: 'USD' }, first)).status, 409);
  assert.equal((await request(accountUpdate, 'DELETE', undefined, first)).status, 409);
  for (const target of [account.id, usd.id, recipientAccount.id]) {
    assert.equal((await request(accountUpdate + '?moveTo=' + target, 'DELETE', undefined, first)).status, 409);
  }
  const beforeMove = (await balances(first)).find(item => item.id === account.id);
  assert.equal((await request(accountUpdate + '?moveTo=' + bank.id, 'DELETE', undefined, first)).status, 204);
  const afterMove = await balances(first);
  assert.ok(!afterMove.some(item => item.id === account.id));
  assert.equal(afterMove.find(item => item.id === bank.id).balance, (BigInt(beforeMove.balance) + 700n).toString());
  const empty = await (await request('/accounts', 'POST', destination, first)).json();
  assert.equal((await request('/accounts/' + empty.id, 'DELETE', undefined, first)).status, 204);

  const savings = await (await request('/accounts', 'POST', { ...destination, name: 'Ahorros' }, first)).json();
  const savingsPath = '/accounts/' + savings.id;
  const transferDraft = {
    requestId: randomUUID(), kind: 'TRANSFER', accountId: bank.id, destinationAccountId: savings.id,
    amountMinor: 20000, date: today, description: 'Pasar a ahorros',
  };
  const dashboardBeforeTransfer = await (await request(dashboardPath, 'GET', undefined, first)).json();
  for (const [destinationAccountId, status] of [[bank.id, 400], [usd.id, 400], [recipientAccount.id, 404]]) {
    assert.equal((await request('/transactions', 'POST', { ...transferDraft, destinationAccountId }, first)).status, status);
  }
  const transfers = await Promise.all(Array.from({ length: 3 }, () => request('/transactions', 'POST', transferDraft, first)));
  assert.deepEqual(transfers.map(response => response.status), [201, 201, 201]);
  const transferred = await Promise.all(transfers.map(response => response.json()));
  const [transfer] = transferred;
  assert.deepEqual(transferred, [transfer, transfer, transfer]);
  assert.equal(transfer.destinationAccountId, savings.id);
  const dashboardAfterTransfer = await (await request(dashboardPath, 'GET', undefined, first)).json();
  for (const field of ['balance', 'expense', 'income', 'plannedPaid', 'expensesByCategory', 'incomeByCategory']) {
    assert.deepEqual(dashboardAfterTransfer[field], dashboardBeforeTransfer[field]);
  }
  assert.equal(dashboardAfterTransfer.recent.filter(item => item.id === transfer.id).length, 1);
  const savingsTransactions = await (await request('/transactions?kind=TRANSFER&accountId=' + savings.id, 'GET', undefined, first)).json();
  assert.deepEqual(savingsTransactions.items, [transfer]);
  const accountBalance = async id => BigInt((await balances(first)).find(item => item.id === id).balance);
  const bankBeforeTransfer = BigInt(dashboardBeforeTransfer.accounts.find(item => item.id === bank.id).balance);
  assert.equal(await accountBalance(bank.id), bankBeforeTransfer - 20000n);
  assert.equal(await accountBalance(savings.id), 20400n);
  assert.equal((await request(savingsPath, 'PATCH', { ...destination, name: 'Ahorros', currency: 'USD' }, first)).status, 409);
  assert.equal((await request(savingsPath, 'DELETE', undefined, first)).status, 409);
  assert.equal((await request(savingsPath + '?moveTo=' + bank.id, 'DELETE', undefined, first)).status, 409);
  const replacement = await (await request('/accounts', 'POST', { ...destination, name: 'Otros ahorros' }, first)).json();
  assert.equal((await request(savingsPath + '?moveTo=' + replacement.id, 'DELETE', undefined, first)).status, 204);
  assert.equal(await accountBalance(replacement.id), 20400n);

  const transferPath = '/transactions/' + transfer.id;
  const { requestId: transferRequestId, ...transferChange } = transferDraft;
  const revisedTransfer = await request(transferPath, 'PATCH', {
    ...transferChange, destinationAccountId: replacement.id, amountMinor: 30000,
  }, first);
  assert.equal(revisedTransfer.status, 200);
  assert.equal(await accountBalance(bank.id), bankBeforeTransfer - 30000n);
  assert.equal(await accountBalance(replacement.id), 30400n);
  assert.equal((await request(transferPath, 'DELETE', undefined, first)).status, 204);
  assert.equal(await accountBalance(bank.id), bankBeforeTransfer);
  assert.equal(await accountBalance(replacement.id), 400n);

  const reserveSource = await (await request('/accounts', 'POST', { ...destination, name: 'Galicia', openingMinor: 10000000 }, first)).json();
  const reserveAccount = await (await request('/accounts', 'POST', { ...destination, name: 'Ahorros para pagos', openingMinor: 0 }, first)).json();
  const savingsTransfer = await (await request('/transactions', 'POST', {
    ...transferDraft, requestId: randomUUID(), accountId: reserveSource.id, destinationAccountId: reserveAccount.id, amountMinor: 3000000,
  }, first)).json();
  const reservable = await (await request('/planning/payments', 'POST', {
    ...plan, name: 'Reserva para alquiler', totalMinor: 6000000,
  }, first)).json();
  const reservablePath = '/planning/payments/' + reservable.id;
  const reservationPath = reservablePath + '/reservation';
  const reserve = { accountId: reserveAccount.id, amountMinor: 3000000, transferId: savingsTransfer.id };
  const readAvailable = async () => (await balances(first)).find(item => item.id === reserveAccount.id);
  const readPlan = async () => (await (await request('/planning/payments?month=' + month, 'GET', undefined, first)).json()).find(item => item.id === reservable.id);
  assert.equal((await request(reservationPath, 'PUT', reserve, second)).status, 404);
  assert.equal((await request(reservationPath, 'PUT', { ...reserve, accountId: recipientAccount.id }, first)).status, 400);
  assert.equal((await request(reservationPath, 'PUT', { ...reserve, amountMinor: 3000001 }, first)).status, 400);
  assert.equal((await request(reservationPath, 'PUT', { ...reserve, accountId: reserveSource.id }, first)).status, 400);
  assert.equal((await request(reservationPath, 'PUT', reserve, first)).status, 204);
  assert.deepEqual((await readPlan()).reservation, reserve);
  assert.equal((await readPlan()).paidMinor, 0);
  assert.equal((await readAvailable()).balance, '3000000');
  assert.equal((await readAvailable()).available, '0');
  assert.equal((await readAvailable()).reserved, '3000000');
  const adjustedDraft = { ...plan, name: reservable.name, totalMinor: 5000000 };
  const adjustedPlan = await request(reservablePath, 'PATCH', adjustedDraft, first);
  assert.equal(adjustedPlan.status, 200);
  assert.deepEqual((await adjustedPlan.json()).reservation, { ...reserve, amountMinor: 2500000 });
  assert.equal((await readAvailable()).available, '500000');
  assert.equal((await readAvailable()).balance, '3000000');
  const restoredPlan = await request(reservablePath, 'PATCH', { ...adjustedDraft, totalMinor: 6000000 }, first);
  assert.equal(restoredPlan.status, 200);
  assert.equal((await restoredPlan.json()).reservation.amountMinor, 2500000);
  assert.equal((await request(reservationPath, 'PUT', reserve, first)).status, 204);
  assert.equal((await request('/transactions/' + savingsTransfer.id, 'DELETE', undefined, first)).status, 409);
  assert.equal((await request('/accounts/' + reserveAccount.id + '?moveTo=' + bank.id, 'DELETE', undefined, first)).status, 409);
  const alternative = await (await request('/planning/payments', 'POST', {
    ...plan, name: 'Otro vencimiento', totalMinor: 1000000,
  }, first)).json();
  const alternativePath = '/planning/payments/' + alternative.id;
  const alreadyAssigned = await request(alternativePath + '/reservation', 'PUT', { accountId: reserveAccount.id, amountMinor: 100000 }, first);
  assert.equal(alreadyAssigned.status, 409);
  assert.equal((await alreadyAssigned.json()).code, 'INSUFFICIENT_AVAILABLE');
  assert.equal((await request(alternativePath + '/reservation', 'PUT', { accountId: reserveSource.id, amountMinor: 100000 }, first)).status, 204);
  assert.equal((await request(alternativePath, 'DELETE', undefined, first)).status, 204);
  assert.equal((await balances(first)).find(item => item.id === reserveSource.id).reserved, '0');

  const firstPart = { ...actual, accountId: reserveAccount.id, amountMinor: 1000000, requestId: randomUUID() };
  assert.equal((await request(reservablePath + '/pay', 'POST', firstPart, first)).status, 200);
  assert.equal((await request(reservablePath + '/pay', 'POST', firstPart, first)).status, 200);
  assert.equal((await readPlan()).reservation.amountMinor, 2000000);
  assert.equal((await readAvailable()).balance, '2000000');
  assert.equal((await readAvailable()).available, '0');
  const [reserveReceipt] = await (await request(reservablePath + '/receipts', 'GET', undefined, first)).json();
  assert.equal((await request(reservablePath + '/receipts/' + reserveReceipt.id, 'PATCH', {
    ...actual, accountId: reserveAccount.id, amountMinor: 1500000,
  }, first)).status, 204);
  assert.equal((await readPlan()).reservation.amountMinor, 1500000);
  const lastPart = { ...firstPart, amountMinor: 1500000, requestId: randomUUID() };
  assert.equal((await request(reservablePath + '/pay', 'POST', lastPart, first)).status, 200);
  assert.equal((await readPlan()).reservation, undefined);
  assert.equal((await readAvailable()).balance, '0');
  assert.equal((await readAvailable()).available, '0');
  const receiptsBefore = await (await request(reservablePath + '/receipts', 'GET', undefined, first)).json();
  const lastReceipt = receiptsBefore.find(item => item.id !== reserveReceipt.id);
  const conversionPath = reservablePath + '/receipts/' + lastReceipt.id + '/reservation';
  assert.equal((await request(conversionPath, 'POST', { accountId: usd.id }, first)).status, 400);
  assert.equal((await readPlan()).status, 'PAID');
  assert.equal((await readAvailable()).balance, '0');
  const corrections = await Promise.all(Array.from({ length: 2 }, () => request(conversionPath, 'POST', { accountId: reserveAccount.id }, first)));
  assert.deepEqual(corrections.map(response => response.status), [204, 204]);
  const reopened = await readPlan();
  assert.equal(reopened.status, 'PENDING');
  assert.equal(reopened.paidMinor, 1500000);
  assert.deepEqual(reopened.reservation, { accountId: reserveAccount.id, amountMinor: 1500000 });
  const afterConversion = await readAvailable();
  assert.equal(afterConversion.balance, '1500000');
  assert.equal(afterConversion.available, '0');
  assert.equal((await request(reservablePath + '/pay', 'POST', lastPart, first)).status, 409);
  const editableReceiptPath = reservablePath + '/receipts/' + reserveReceipt.id;
  assert.equal((await request(editableReceiptPath, 'DELETE', undefined, first)).status, 204);
  assert.equal((await request(editableReceiptPath, 'DELETE', undefined, first)).status, 204);
  const afterRemoval = await readPlan();
  assert.equal(afterRemoval.paidMinor, 0);
  assert.equal(afterRemoval.paidDate, undefined);
  assert.equal(afterRemoval.reservation.amountMinor, 1500000);
  assert.equal((await readAvailable()).available, '1500000');
  assert.deepEqual(await (await request(reservablePath + '/receipts', 'GET', undefined, first)).json(), []);

  const login = await request('/auth/login', 'POST', { email: firstUser.email, password }, first);
  assert.equal(login.status, 200);
  const rotated = login.headers.get('set-cookie').split(';')[0];
  assert.notEqual(rotated, first);
  assert.equal((await request('/auth/me', 'GET', undefined, first)).status, 401);
  assert.equal((await request('/auth/me', 'GET', undefined, rotated)).status, 200);
  const [otherSession] = await (await request('/auth/sessions', 'GET', undefined, second)).json();
  assert.equal((await request('/auth/sessions/' + otherSession.id, 'DELETE', undefined, rotated)).status, 404);
  await Session.updateOne({ _id: otherSession.id }, { expiresAt: new Date(0) });
  assert.equal((await request('/auth/me', 'GET', undefined, second)).status, 401);
  assert.equal((await request('/auth/logout', 'POST', {}, rotated)).status, 204);
  assert.equal((await request('/auth/me', 'GET', undefined, rotated)).status, 401);
});
