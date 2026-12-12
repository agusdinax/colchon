import { createHash } from 'node:crypto';
import mongoose from 'mongoose';
import { defaultCategoryIcon } from '../../../../packages/domain/category-icons.js';
import { FinancialAccount, Category, Transaction } from '../models/index.js';
import { ApiError } from '../middleware/errors.js';
import { audit } from './security.js';

export const accountView = ({ id, name, currency, openingMinor, kind }) => ({ id, name, currency, openingMinor, kind });
export const categoryView = ({ id, name, kind, icon }) => ({ id, name, kind, icon: icon ?? defaultCategoryIcon(name) });
export const movementView = ({ id, date, accountId, categoryId, description, currency, amountMinor, kind, plannedPaymentId }) =>
  ({ id, date, accountId: String(accountId), categoryId: String(categoryId), description, currency, amountMinor, kind, plannedPaymentId: plannedPaymentId?.toString() });

const unavailable = () => new ApiError(404, 'NOT_FOUND', 'El recurso no está disponible.');

export async function validateReferences(spaceId, input, session) {
  const account = await FinancialAccount.findOne({ _id: input.accountId, spaceId }).session(session);
  if (!account) throw unavailable();
  const category = await Category.findOne({ _id: input.categoryId, spaceId, kind: input.kind }).session(session);
  if (!category) throw unavailable();
  return account.currency;
}

export async function createMovement({ spaceId, userId }, { requestId, ...input }) {
  const requestFingerprint = createHash('sha256').update(JSON.stringify(input)).digest('hex');
  const retry = existing => {
    if (!existing || existing.deletedAt || existing.requestFingerprint !== requestFingerprint) {
      throw new ApiError(409, 'REQUEST_CONFLICT', 'Este intento ya se procesó. Actualizá los movimientos.');
    }
    return movementView(existing);
  };
  try {
    return await mongoose.connection.transaction(async session => {
      const existing = await Transaction.findOne({ spaceId, requestId }).session(session);
      if (existing) return retry(existing);
      const currency = await validateReferences(spaceId, input, session);
      const [record] = await Transaction.create([{
        ...input, currency, spaceId, authorId: userId, requestId, requestFingerprint
      }], { session });
      await audit(session, userId, spaceId, 'transactions:create', record.id);
      return movementView(record);
    });
  } catch (error) {
    if (error.code !== 11000) throw error;
    return retry(await Transaction.findOne({ spaceId, requestId }));
  }
}

export async function changeMovement({ spaceId, userId }, id, input) {
  return mongoose.connection.transaction(async session => {
    const scoped = { _id: id, spaceId, deletedAt: null };
    const existing = await Transaction.findOne(scoped).session(session);
    if (!existing) throw unavailable();
    if (existing.plannedPaymentId) throw new ApiError(409, 'LINKED_PAYMENT', 'Este movimiento está vinculado a un pago de tu planificación.');
    const update = input
      ? { ...input, currency: await validateReferences(spaceId, input, session) }
      : { deletedAt: new Date() };
    const record = await Transaction.findOneAndUpdate(scoped, update, { returnDocument: 'after', session });
    await audit(session, userId, spaceId, input ? 'transactions:update' : 'transactions:delete', id);
    return movementView(record);
  });
}

export async function dashboard(spaceId, currency, month) {
  return mongoose.connection.transaction(async session => {
    const accounts = await FinancialAccount.find({ spaceId, currency }).sort({ createdAt: 1 }).session(session);
    const scoped = { spaceId, currency, deletedAt: null };
    const grouped = await Transaction.aggregate([
      { $match: scoped },
      { $group: {
        _id: { accountId: '$accountId', kind: '$kind', inMonth: { $eq: [{ $substrBytes: ['$date', 0, 7] }, month] } },
        total: { $sum: { $toDecimal: '$amountMinor' } },
      } },
    ]).session(session);
    const balances = new Map(accounts.map(account => [account.id, BigInt(account.openingMinor)]));
    let income = 0n;
    let expense = 0n;
    for (const { _id: { accountId, kind, inMonth }, total } of grouped) {
      const amount = BigInt(total.toString());
      const id = String(accountId);
      if (kind === 'INCOME') {
        balances.set(id, balances.get(id) + amount);
        if (inMonth) income += amount;
      } else {
        balances.set(id, balances.get(id) - amount);
        if (inMonth) expense += amount;
      }
    }
    const recent = await Transaction.find({ ...scoped, date: { $regex: '^' + month + '-' } })
      .sort({ date: -1, _id: -1 }).limit(5).session(session);
    return {
      balance: [...balances.values()].reduce((sum, value) => sum + value, 0n).toString(),
      income: income.toString(), expense: expense.toString(),
      accounts: accounts.map(account => ({ ...accountView(account), balance: balances.get(account.id).toString() })),
      recent: recent.map(movementView)
    };
  }, { readConcern: { level: 'snapshot' } });
}
