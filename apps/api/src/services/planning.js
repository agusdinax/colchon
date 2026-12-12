import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { FinancialSpace, PlannedPayment, PlanningShare, Transaction } from '../models/index.js';
import { ApiError } from '../middleware/errors.js';
import { audit } from './security.js';
import { validateReferences } from './ledger.js';

export const REMINDER_DAYS = [0, 1, 3, 7];
export const MONTHLY_PAYMENT_LIMIT = 500;

export function reminderDate(dueDate, days) {
  const utc = new Date(dueDate + 'T00:00:00Z');
  utc.setUTCDate(utc.getUTCDate() - days);
  return utc.toISOString().slice(0, 10);
}

export function personalShare(totalMinor, shared, otherMinor) {
  if (!shared) return totalMinor;
  return otherMinor === undefined ? Number((BigInt(totalMinor) + 1n) / 2n) : totalMinor - otherMinor;
}

export function dateInZone(timeZone, now = new Date()) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

export function paymentView(record, today) {
  const { id, name, description, currency, totalMinor, shareMinor, shared, splitMode, payWith, dueDate, reminderDays, remindOn, state, paidDate, otherPaidDate } = record;
  return {
    id, name, description: description ?? '', currency, totalMinor, shareMinor, shared, payWith, dueDate, reminderDays, paidDate,
    splitMode: shared ? splitMode ?? 'EQUAL' : undefined,
    otherMinor: shared ? totalMinor - shareMinor : undefined,
    otherPaidDate: shared ? otherPaidDate : undefined,
    status: state === 'PENDING' && dueDate < today ? 'OVERDUE' : state,
    alert: state === 'PENDING' && remindOn <= today,
  };
}

function fields({ otherMinor, ...input }) {
  return {
    ...input, payWith: input.shared ? input.payWith : '',
    splitMode: input.shared && otherMinor !== undefined ? 'CUSTOM' : 'EQUAL',
    shareMinor: personalShare(input.totalMinor, input.shared, otherMinor),
    remindOn: reminderDate(input.dueDate, input.reminderDays),
  };
}

export function paymentsInMonth(month) {
  return { dueDate: { $gte: month + '-01', $lte: month + '-31' } };
}

async function ensureCapacity(spaceId, date, session) {
  // Serialize writes that can add an item to a month before counting it.
  await FinancialSpace.updateOne({ _id: spaceId }, { $inc: { planningRevision: 1 } }, { session });
  const count = await PlannedPayment.countDocuments({ spaceId, ...paymentsInMonth(date.slice(0, 7)) }).session(session);
  if (count >= MONTHLY_PAYMENT_LIMIT) {
    throw new ApiError(409, 'MONTH_FULL', 'Llegaste al límite de gastos planificados de ese mes.');
  }
}

const missing = () => new ApiError(404, 'NOT_FOUND', 'El gasto planificado no está disponible.');
const closed = () => new ApiError(409, 'PAYMENT_CLOSED', 'Este gasto ya está pagado o cancelado.');

export async function createPlannedPayment(context, input) {
  const { spaceId, userId, today } = context;
  return mongoose.connection.transaction(async session => {
    await ensureCapacity(spaceId, input.dueDate, session);
    const [record] = await PlannedPayment.create([{
      ...fields(input), spaceId, authorId: userId, state: 'PENDING',
    }], { session });
    await audit(session, userId, spaceId, 'planning:create', record.id);
    return paymentView(record, today);
  });
}

export async function changePlannedPayment({ spaceId, userId, today }, id, input) {
  return mongoose.connection.transaction(async session => {
    const record = await PlannedPayment.findOne({ _id: id, spaceId }).session(session);
    if (!record) throw missing();
    if (record.state !== 'PENDING') throw closed();
    const next = input ? fields(input) : null;
    if (record.otherPaidDate && (!next || !next.shared || next.currency !== record.currency
      || next.totalMinor !== record.totalMinor || next.shareMinor !== record.shareMinor)) {
      throw new ApiError(409, 'OTHER_PART_PAID', 'Para cambiar el importe, la división o cancelar el gasto, primero corregí el estado de la otra parte.');
    }
    if (input && !input.shared && await PlanningShare.exists({
      paymentId: record._id, spaceId, state: { $in: ['INVITED', 'ACCEPTED'] },
    }).session(session)) {
      throw new ApiError(409, 'SHARE_ACTIVE', 'Quitá el acceso a este gasto antes de desactivar la división.');
    }
    if (input && input.dueDate.slice(0, 7) !== record.dueDate.slice(0, 7)) {
      await ensureCapacity(spaceId, input.dueDate, session);
    }
    record.set(next ?? { state: 'CANCELLED' });
    await record.save({ session });
    await audit(session, userId, spaceId, input ? 'planning:update' : 'planning:cancel', id);
    return paymentView(record, today);
  });
}

export async function recordPlannedPayment({ spaceId, userId, today }, id, input) {
  if (input.date > today) throw new ApiError(400, 'FUTURE_PAYMENT', 'Ingresá la fecha del pago realizado.');
  return mongoose.connection.transaction(async session => {
    const record = await PlannedPayment.findOne({ _id: id, spaceId }).session(session);
    if (!record) throw missing();
    if (record.state === 'CANCELLED') throw closed();
    if (record.state === 'PAID') {
      const existing = await Transaction.findOne({ _id: record.transactionId, spaceId }).session(session);
      if (existing?.accountId.toString() === input.accountId && existing.categoryId.toString() === input.categoryId && existing.date === input.date) {
        return paymentView(record, today);
      }
      throw closed();
    }
    const movement = { ...input, kind: 'EXPENSE', description: record.name, amountMinor: record.shareMinor };
    const currency = await validateReferences(spaceId, movement, session);
    if (currency !== record.currency) {
      throw new ApiError(400, 'CURRENCY_MISMATCH', 'Elegí una cuenta con la misma moneda que el gasto.');
    }
    const [transaction] = await Transaction.create([{
      ...movement, currency, spaceId, authorId: userId, requestId: randomUUID(), plannedPaymentId: record.id,
    }], { session });
    record.set({ state: 'PAID', paidDate: input.date, transactionId: transaction.id });
    await record.save({ session });
    await audit(session, userId, spaceId, 'transactions:create', transaction.id);
    await audit(session, userId, spaceId, 'planning:mark_paid', record.id);
    return paymentView(record, today);
  });
}

export async function changeOtherPayment({ spaceId, userId, today }, targetId, date, asRecipient = false) {
  if (date && date > today) throw new ApiError(400, 'FUTURE_PAYMENT', 'Ingresá la fecha en que se pagó o se entregó el dinero.');
  return mongoose.connection.transaction(async session => {
    let filter = { _id: targetId, spaceId };
    if (asRecipient) {
      const share = await PlanningShare.findOne({ _id: targetId, recipientId: userId, state: 'ACCEPTED' }).session(session);
      if (!share) throw missing();
      filter = { _id: share.paymentId, spaceId: share.spaceId };
    }
    const record = await PlannedPayment.findOne({ ...filter, shared: true }).session(session);
    if (!record) throw missing();
    if (record.state === 'CANCELLED') throw closed();
    if ((record.otherPaidDate ?? null) === date) return;
    record.otherPaidDate = date ?? undefined;
    await record.save({ session });
    await audit(session, userId, record.spaceId, date ? 'planning:mark_other_paid' : 'planning:clear_other_payment', record.id);
  });
}
