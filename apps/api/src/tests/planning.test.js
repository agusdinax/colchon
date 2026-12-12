import test from 'node:test';
import assert from 'node:assert/strict';
import { dateInZone, paymentView, personalShare, reminderDate } from '../services/planning.js';

test('the personal half rounds up by at most one minor unit', () => {
  assert.equal(personalShare(85000000, true), 42500000);
  assert.equal(personalShare(85000001, true), 42500001);
  assert.equal(personalShare(85000001, false), 85000001);
  assert.equal(personalShare(500000, true, 200000), 300000);
});

test('reminders cross month boundaries and compare dates in the profile timezone', () => {
  assert.equal(reminderDate('2028-03-01', 3), '2028-02-27');
  assert.equal(dateInZone('America/Argentina/Buenos_Aires', new Date('2028-03-01T01:00:00Z')), '2028-02-29');
  const plan = { state: 'PENDING', dueDate: '2028-03-01', remindOn: '2028-02-27' };
  assert.equal(paymentView(plan, '2028-02-29').alert, true);
  assert.equal(paymentView(plan, '2028-03-02').status, 'OVERDUE');
  assert.equal(paymentView({ ...plan, state: 'PAID' }, '2028-03-02').alert, false);
});
