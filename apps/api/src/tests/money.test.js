import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMinor, reservationCapacity } from '../../../../packages/domain/money.js';
import { movement } from '../modules/validation.js';

test('money uses exact currency-specific minor units and rejects rounding', () => {
  assert.equal(parseMinor('12500,01', 'ARS'), 1250001);
  assert.equal(parseMinor('0.000001', 'USDT'), 1);
  assert.equal(parseMinor('0.001', 'USD'), null);
  assert.equal(parseMinor('0,0000001', 'USDT'), null);
  assert.equal(parseMinor('1e3', 'ARS'), null);
  assert.equal(parseMinor('10000000000,01', 'ARS'), null);
});

test('reservation capacity adds back the funds already held for the same payment', () => {
  assert.equal(reservationCapacity('6000', 4000), 10000n);
  assert.equal(reservationCapacity('-2000', 4000), 4000n);
  assert.equal(reservationCapacity('-2000'), 0n);
});

test('movement validation rejects invalid dates, unknown properties and noninteger amounts', () => {
  const id = '0123456789abcdef01234567';
  const record = { accountId: id, categoryId: id, kind: 'EXPENSE', amountMinor: 1, date: '2024-02-29', description: '' };
  assert.equal(movement.safeParse(record).success, true);
  assert.equal(movement.safeParse({ ...record, date: '2025-02-29' }).success, false);
  assert.equal(movement.safeParse({ ...record, amountMinor: 0.5 }).success, false);
  assert.equal(movement.safeParse({ ...record, userId: id }).success, false);
  assert.equal(movement.parse({ ...record, categoryId: undefined }).categoryId, null);
  assert.equal(movement.safeParse({ ...record, kind: 'INCOME', categoryId: null }).success, false);
});
