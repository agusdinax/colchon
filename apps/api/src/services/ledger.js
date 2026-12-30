import { createHash } from 'node:crypto';
import mongoose from 'mongoose';
import { defaultAccountIcon, defaultCategoryIcon } from '../../../../packages/domain/category-icons.js';
import { FinancialAccount, Category, PaymentReservation, Transaction } from '../models/index.js';
import { ApiError } from '../middleware/errors.js';
import { audit } from './security.js';

export const accountView = ({ id, name, currency, openingMinor, kind, icon }) =>
  ({ id, name, currency, openingMinor, kind, icon: icon ?? defaultAccountIcon(kind) });
export const categoryView = ({ id, name, kind, icon }) => ({ id, name, kind, icon: icon ?? defaultCategoryIcon(name) });
export const movementView = ({ id, date, accountId, destinationAccountId, categoryId, description, currency, amountMinor, kind, plannedPaymentId }) => ({
  id, date, accountId: String(accountId), destinationAccountId: destinationAccountId?.toString(),
  categoryId: categoryId?.toString() ?? null, description, currency, amountMinor, kind, plannedPaymentId: plannedPaymentId?.toString(),
});

const unavailable = () => new ApiError(404, 'NOT_FOUND', 'El recurso no está disponible.');

export async function validateReferences(spaceId, input, session) {
  // Serialize movement writes with account deletion and currency changes.
  const accountIds = input.kind === 'TRANSFER' ? [input.accountId, input.destinationAccountId].sort() : [input.accountId];
  const currencies = new Set();
  for (const id of accountIds) {
    const account = await FinancialAccount.findOneAndUpdate(
      { _id: id, spaceId }, { $inc: { movementRevision: 1 } }, { session }
    );
    if (!account) throw unavailable();
    currencies.add(account.currency);
  }
  if (currencies.size > 1) throw new ApiError(400, 'CURRENCY_MISMATCH', 'Elegí dos cuentas de la misma moneda.');
  if (input.categoryId != null) {
    const category = await Category.exists({ _id: input.categoryId, spaceId, kind: input.kind }).session(session);
    if (!category) throw unavailable();
  }
  return currencies.values().next().value;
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
    if (existing.kind === 'TRANSFER' && await PaymentReservation.exists({ spaceId, transferId: existing._id }).session(session)) {
      throw new ApiError(409, 'TRANSFER_RESERVED', 'La transferencia está vinculada a una reserva. Desvinculala en Planificar antes de modificarla.');
    }
    const update = input
      ? {
        ...input, destinationAccountId: input.destinationAccountId ?? null, categoryId: input.categoryId ?? null,
        currency: await validateReferences(spaceId, input, session),
      }
      : { deletedAt: new Date() };
    const record = await Transaction.findOneAndUpdate(scoped, update, { returnDocument: 'after', session });
    await audit(session, userId, spaceId, input ? 'transactions:update' : 'transactions:delete', id);
    return movementView(record);
  });
}

async function summarizeAccounts(accounts, scope, session, month) {
  const accountIds = accounts.map(account => account._id);
  const monthGroup = month ? {
    inMonth: { $eq: [{ $substrBytes: ['$date', 0, 7] }, month] },
    planned: { $ne: [{ $ifNull: ['$plannedPaymentId', null] }, null] },
  } : {};
  const grouped = await Transaction.aggregate([
    { $match: { ...scope, $or: [{ accountId: { $in: accountIds } }, { destinationAccountId: { $in: accountIds } }] } },
    { $set: { accountIds: {
      $cond: [{ $eq: ['$kind', 'TRANSFER'] }, ['$accountId', '$destinationAccountId'], ['$accountId']],
    } } },
    { $unwind: { path: '$accountIds', includeArrayIndex: 'accountIndex' } },
    { $match: { accountIds: { $in: accountIds } } },
    { $group: {
      _id: {
        accountId: '$accountIds', kind: '$kind', ...monthGroup,
        credit: { $or: [{ $eq: ['$kind', 'INCOME'] }, { $eq: ['$accountIndex', 1] }] },
      },
      total: { $sum: { $toDecimal: '$amountMinor' } },
    } },
  ]).session(session);
  const balances = new Map(accounts.map(account => [account.id, BigInt(account.openingMinor)]));
  let income = 0n;
  let expense = 0n;
  let plannedPaid = 0n;
  for (const { _id: { accountId, kind, inMonth, planned, credit }, total } of grouped) {
    const amount = BigInt(total.toString());
    const id = String(accountId);
    balances.set(id, balances.get(id) + (credit ? amount : -amount));
    if (inMonth && kind === 'INCOME') income += amount;
    if (inMonth && kind === 'EXPENSE') {
      if (planned) plannedPaid += amount;
      else expense += amount;
    }
  }
  const reservations = await PaymentReservation.aggregate([
    { $match: { spaceId: scope.spaceId, accountId: { $in: accountIds } } },
    { $group: { _id: '$accountId', total: { $sum: { $toDecimal: '$amountMinor' } } } },
  ]).session(session);
  const reserved = new Map(reservations.map(({ _id, total }) => [String(_id), BigInt(total.toString())]));
  const totalBalance = [...balances.values()].reduce((sum, value) => sum + value, 0n);
  const totalReserved = [...reserved.values()].reduce((sum, value) => sum + value, 0n);
  return {
    balance: totalBalance.toString(), reserved: totalReserved.toString(), available: (totalBalance - totalReserved).toString(),
    income: income.toString(), expense: expense.toString(), plannedPaid: plannedPaid.toString(),
    accounts: accounts.map(account => {
      const balance = balances.get(account.id);
      const held = reserved.get(account.id) ?? 0n;
      return { ...accountView(account), balance: balance.toString(), reserved: held.toString(), available: (balance - held).toString() };
    }),
  };
}

export async function availableInAccount(account, session) {
  const { available } = await summarizeAccounts([account], { spaceId: account.spaceId, deletedAt: null }, session);
  return BigInt(available);
}

export async function listAccountBalances(spaceId, limit) {
  return mongoose.connection.transaction(async session => {
    const accounts = await FinancialAccount.find({ spaceId }).sort({ name: 1 }).limit(limit).session(session);
    const result = await summarizeAccounts(accounts, { spaceId, deletedAt: null }, session);
    return result.accounts;
  }, { readConcern: { level: 'snapshot' } });
}

export async function dashboard(spaceId, currency, month) {
  return mongoose.connection.transaction(async session => {
    const accounts = await FinancialAccount.find({ spaceId, currency }).sort({ createdAt: 1 }).session(session);
    const scoped = { spaceId, currency, deletedAt: null };
    const result = await summarizeAccounts(accounts, scoped, session, month);
    const recent = await Transaction.find({ ...scoped, date: { $regex: '^' + month + '-' } })
      .sort({ date: -1, _id: -1 }).limit(5).session(session);
    const groups = await Transaction.aggregate([
      { $match: { ...scoped, date: { $regex: '^' + month + '-' }, kind: { $in: ['INCOME', 'EXPENSE'] }, plannedPaymentId: null } },
      { $group: { _id: { kind: '$kind', categoryId: { $ifNull: ['$categoryId', null] } }, amount: { $sum: { $toDecimal: '$amountMinor' } }, count: { $sum: 1 } } },
      { $sort: { amount: -1, _id: 1 } },
      { $project: { _id: 0, categoryId: { $toString: '$_id.categoryId' }, kind: '$_id.kind', amount: { $toString: '$amount' }, count: 1 } },
    ]).session(session);
    const byKind = kind => groups.filter(row => row.kind === kind)
      .map(({ categoryId, amount, count }) => ({ categoryId, amount, count }));
    return { ...result, expensesByCategory: byKind('EXPENSE'), incomeByCategory: byKind('INCOME'), recent: recent.map(movementView) };
  }, { readConcern: { level: 'snapshot' } });
}
