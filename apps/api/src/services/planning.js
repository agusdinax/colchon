import { invite } from './planning-invitations.js';
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { reservationCapacity } from '../../../../packages/domain/money.js';
import { FinancialAccount, FinancialSpace, PaymentReservation, PlannedPayment, PlanningShare, Transaction } from '../models/index.js';
import { ApiError } from '../middleware/errors.js';
import { audit } from './security.js';
import { availableInAccount, validateReferences } from './ledger.js';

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

function paidAmount(record) {
  return record.paidMinor ?? (record.state === 'PAID' ? record.shareMinor : 0);
}

function otherPaidAmount(record) {
  return record.otherPaidMinor ?? (record.otherPaidDate ? record.totalMinor - record.shareMinor : 0);
}

export function reservationView(record) {
  if (!record) return undefined;
  return { accountId: String(record.accountId), amountMinor: record.amountMinor, transferId: record.transferId?.toString() };
}

export function paymentView(record, today, reservation) {
  const { id, name, description, currency, totalMinor, shareMinor, shared, splitMode, payWith, dueDate, reminderDays, remindOn, state, paidDate, otherPaidDate, cardId, statementMonth } = record;
  return {
    id, name, description: description ?? '', currency, totalMinor, shareMinor, shared, payWith, dueDate, reminderDays, paidDate,
    paidMinor: paidAmount(record), otherPaidMinor: shared ? otherPaidAmount(record) : undefined,
    cardId: cardId?.toString(), statementMonth, reservation: reservationView(reservation),
    splitMode: shared ? splitMode ?? 'EQUAL' : undefined,
    otherMinor: shared ? totalMinor - shareMinor : undefined,
    otherPaidDate: shared ? otherPaidDate : undefined,
    status: state === 'PENDING' && dueDate < today ? 'OVERDUE' : state,
    alert: state === 'PENDING' && remindOn <= today,
  };
}

function fields({ otherMinor, ...input }) {
  if (otherMinor !== undefined && (!input.shared || otherMinor >= input.totalMinor)) {
    throw new ApiError(400, 'INVALID_SPLIT', 'La parte de la otra persona debe ser menor al total y mayor a cero.');
  }
  if (input.shared && input.totalMinor < 2) {
    throw new ApiError(400, 'INVALID_SPLIT', 'El total es demasiado chico para dividirlo en dos partes.');
  }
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

export async function insertPlannedPayment(context, { inviteEmail, ...input }, session, statement) {
  const { spaceId, userId } = context;
  await ensureCapacity(spaceId, input.dueDate, session);
  const [record] = await PlannedPayment.create([{
    ...fields(input), ...statement, spaceId, authorId: userId, state: 'PENDING',
  }], { session });
  await audit(session, userId, spaceId, 'planning:create', record.id);
  if (inviteEmail) await invite(context, record.id, inviteEmail, session);
  return record;
}

export async function createPlannedPayment(context, input) {
  return mongoose.connection.transaction(async session => {
    const record = await insertPlannedPayment(context, input, session);
    return paymentView(record, context.today);
  });
}

export async function changePlannedPayment(context, id, input) {
  const { spaceId, userId, today } = context;
  const { inviteEmail, ...payment } = input ?? {};
  return mongoose.connection.transaction(async session => {
    const record = await PlannedPayment.findOne({ _id: id, spaceId }).session(session);
    if (!record) throw missing();
    if (record.state === 'CANCELLED' || (!input && record.state === 'PAID')) throw closed();
    const next = input ? fields(payment) : null;
    if (record.cardId && next && next.currency !== record.currency) {
      throw new ApiError(400, 'CARD_CURRENCY_MISMATCH', 'El resumen tiene que conservar la moneda de la tarjeta.');
    }
    if (paidAmount(record) > 0 && (!next || next.currency !== record.currency || next.totalMinor !== record.totalMinor
      || next.shared !== record.shared || next.shareMinor !== record.shareMinor)) {
      throw new ApiError(409, 'PART_ALREADY_PAID', 'El gasto tiene un pago registrado. Conservá los importes, la moneda y la división.');
    }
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
    const reservations = { paymentId: record._id };
    let ownReservation;
    if (!next) {
      await PaymentReservation.deleteMany(reservations).session(session);
    } else {
      const held = await PaymentReservation.find(reservations).session(session);
      if (next.currency !== record.currency && held.some(item => !item.shareId)) {
        throw new ApiError(409, 'RESERVATION_IN_USE', 'Liberá tu reserva antes de cambiar la moneda del gasto.');
      }
      for (const item of held) {
        const remaining = item.shareId
          ? next.totalMinor - next.shareMinor - (record.otherLedgerPaidMinor ?? 0)
          : next.shareMinor - paidAmount(record);
        if (next.currency !== record.currency || remaining <= 0) {
          await item.deleteOne({ session });
          continue;
        }
        if (item.amountMinor > remaining) {
          item.amountMinor = remaining;
          await item.save({ session });
        }
        if (!item.shareId) ownReservation = item;
      }
    }
    record.set(next ?? { state: 'CANCELLED' });
    await record.save({ session });
    await audit(session, userId, spaceId, input ? 'planning:update' : 'planning:cancel', id);
    if (inviteEmail) await invite(context, id, inviteEmail, session);
    return paymentView(record, today, ownReservation);
  });
}

async function paymentPlan({ spaceId, userId }, id, asRecipient, session) {
  const share = asRecipient ? await PlanningShare.findOne({ _id: id, recipientId: userId, state: 'ACCEPTED' }).session(session) : null;
  if (asRecipient && !share) throw missing();
  const record = await PlannedPayment.findOne(share
    ? { _id: share.paymentId, spaceId: share.spaceId, shared: true }
    : { _id: id, spaceId }).session(session);
  if (!record) throw missing();
  return record;
}

export async function changePaymentReservation(context, id, input, asRecipient = false) {
  const { spaceId, userId } = context;
  await mongoose.connection.transaction(async session => {
    const record = await paymentPlan(context, id, asRecipient, session);
    const scope = { spaceId, paymentId: record._id };
    const current = await PaymentReservation.findOne(scope).session(session);
    if (!input && !current) return;
    // Serialize changes with payments, plan edits and access revocation.
    record.sharingRevision = (record.sharingRevision ?? 0) + 1;
    await record.save({ session });

    if (!input) {
      await current.deleteOne({ session });
    } else {
      const pending = asRecipient ? record.totalMinor - record.shareMinor - (record.otherLedgerPaidMinor ?? 0)
        : record.shareMinor - paidAmount(record);
      if (record.state === 'CANCELLED' || pending <= 0) throw closed();
      await savePaymentReservation(scope, record.currency, pending, current, input, asRecipient ? id : undefined, session);
    }
    await audit(session, userId, spaceId, input ? 'planning:reserve' : 'planning:release_reservation', record.id);
  });
}

async function savePaymentReservation(scope, currency, pending, current, { accountId, amountMinor, transferId }, shareId, session) {
  if (amountMinor > pending) throw new ApiError(400, 'RESERVATION_TOO_LARGE', 'La reserva no puede superar el importe pendiente.');
  const account = await FinancialAccount.findOneAndUpdate(
    { _id: accountId, spaceId: scope.spaceId }, { $inc: { movementRevision: 1 } }, { session },
  );
  if (!account || account.currency !== currency) {
    throw new ApiError(400, 'INVALID_RESERVATION_ACCOUNT', 'Elegí una cuenta propia en la moneda del gasto.');
  }
  const alreadyReserved = current?.accountId.toString() === accountId ? current.amountMinor : 0;
  if (amountMinor > alreadyReserved && BigInt(amountMinor) > reservationCapacity(await availableInAccount(account, session), alreadyReserved)) {
    throw new ApiError(409, 'INSUFFICIENT_AVAILABLE', 'El importe supera lo que queda libre para reservar en esa cuenta.');
  }
  if (transferId) {
    const transfer = await Transaction.findOneAndUpdate(
      { _id: transferId, spaceId: scope.spaceId, kind: 'TRANSFER', destinationAccountId: accountId, currency, deletedAt: null },
      { $inc: { reservationRevision: 1 } }, { session },
    );
    if (!transfer) throw new ApiError(400, 'INVALID_RESERVATION_TRANSFER', 'Elegí una transferencia que haya llegado a esa cuenta.');
    const linked = await PaymentReservation.find({
      spaceId: scope.spaceId, transferId, paymentId: { $ne: scope.paymentId },
    }, 'amountMinor').session(session);
    const assigned = linked.reduce((total, item) => total + BigInt(item.amountMinor), BigInt(amountMinor));
    if (assigned > BigInt(transfer.amountMinor)) {
      throw new ApiError(409, 'TRANSFER_ALREADY_RESERVED', 'El importe supera lo que queda de esa transferencia para reservar.');
    }
  }
  await PaymentReservation.updateOne(scope, {
    $set: { accountId, amountMinor, transferId: transferId ?? null, ...(shareId ? { shareId } : {}) },
  }, { upsert: true, session });
}

async function applyPaymentToReservation(scope, amount, session) {
  const reservation = await PaymentReservation.findOne(scope).session(session);
  if (!reservation || amount <= 0) return reservation;
  if (amount >= reservation.amountMinor) {
    await reservation.deleteOne({ session });
    return undefined;
  }
  reservation.amountMinor -= amount;
  await reservation.save({ session });
  return reservation;
}

const receiptView = ({ id, date, amountMinor, accountId, categoryId }) =>
  ({ id, date, amountMinor, accountId: String(accountId), categoryId: categoryId?.toString() ?? null });

export async function listPaymentReceipts(context, id, asRecipient = false) {
  const record = await paymentPlan(context, id, asRecipient);
  const transactions = await Transaction.find({
    spaceId: context.spaceId, plannedPaymentId: record._id, deletedAt: null,
  }).sort({ date: -1, _id: -1 });
  return transactions.map(receiptView);
}

export async function changePaymentReceipt(context, id, receiptId, { mode, input }, asRecipient = false) {
  const { spaceId, userId, today } = context;
  if (mode === 'edit' && input.date > today) throw new ApiError(400, 'FUTURE_PAYMENT', 'Ingresá la fecha del pago realizado.');
  await mongoose.connection.transaction(async session => {
    const record = await paymentPlan(context, id, asRecipient, session);
    const scope = { spaceId, plannedPaymentId: record._id };
    const receipt = await Transaction.findOne({ ...scope, _id: receiptId }).session(session);
    if (!receipt) throw missing();
    if (receipt.deletedAt) {
      if (mode === 'delete' && !receipt.convertedReservationAccountId) return;
      if (mode === 'reserve' && receipt.convertedReservationAccountId?.toString() === input.accountId) return;
      throw new ApiError(409, 'RECEIPT_REMOVED', 'Este pago ya se quitó. Actualizá el historial.');
    }
    if (record.state === 'CANCELLED') throw closed();

    const previous = asRecipient ? record.otherLedgerPaidMinor ?? 0 : paidAmount(record);
    const target = asRecipient ? record.totalMinor - record.shareMinor : record.shareMinor;
    const difference = (mode === 'edit' ? input.amountMinor : 0) - receipt.amountMinor;
    const paid = previous + difference;
    if (paid < 0 || paid > target) throw new ApiError(400, 'INVALID_PAYMENT_AMOUNT', 'El total pagado debe estar entre cero y tu parte.');

    if (mode === 'edit') {
      const currency = await validateReferences(spaceId, { ...input, kind: 'EXPENSE' }, session);
      if (currency !== record.currency) throw new ApiError(400, 'CURRENCY_MISMATCH', 'Elegí una cuenta con la misma moneda que el gasto.');
      receipt.set(input);
    } else {
      receipt.deletedAt = new Date();
      if (mode === 'reserve') receipt.convertedReservationAccountId = input.accountId;
    }
    await receipt.save({ session });
    const latest = await Transaction.findOne({ ...scope, deletedAt: null }).sort({ date: -1, _id: -1 }).session(session);
    if (asRecipient) {
      const reported = otherPaidAmount(record);
      const manual = reported > previous;
      record.set({
        otherLedgerPaidMinor: paid, otherPaidMinor: manual ? Math.max(reported, paid) : paid,
        otherPaidDate: manual && reported > paid ? record.otherPaidDate : latest?.date,
      });
    } else {
      record.set({ paidMinor: paid, paidDate: latest?.date, transactionId: latest?._id, state: paid === target ? 'PAID' : 'PENDING' });
    }
    // Serialize edits with new payments, other edits and access removal.
    record.sharingRevision = (record.sharingRevision ?? 0) + 1;
    await record.save({ session });
    const reservationScope = { spaceId, paymentId: record._id };
    if (mode === 'reserve') {
      const current = await PaymentReservation.findOne(reservationScope).session(session);
      await savePaymentReservation(reservationScope, record.currency, target - paid, current, {
        accountId: input.accountId, amountMinor: receipt.amountMinor + (current?.amountMinor ?? 0),
      }, asRecipient ? id : undefined, session);
    } else if (mode === 'edit') {
      await applyPaymentToReservation(reservationScope, difference, session);
    }
    await audit(session, userId, spaceId, mode === 'edit' ? 'transactions:update' : 'transactions:delete', receipt.id);
    const event = { edit: 'planning:edit_payment', delete: 'planning:remove_payment', reserve: 'planning:convert_payment_to_reservation' };
    await audit(session, userId, record.spaceId, event[mode], record.id);
  });
}

export async function recordPlannedPayment({ spaceId, userId, today }, id, { requestId, amountMinor, ...input }, asRecipient = false) {
  if (input.date > today) throw new ApiError(400, 'FUTURE_PAYMENT', 'Ingresá la fecha del pago realizado.');
  return mongoose.connection.transaction(async session => {
    const record = await paymentPlan({ spaceId, userId }, id, asRecipient, session);
    const reservationScope = { spaceId, paymentId: record._id };
    const currentView = async () => paymentView(record, today, asRecipient ? undefined : await PaymentReservation.findOne(reservationScope).session(session));
    const matches = transaction => !transaction?.deletedAt && transaction?.plannedPaymentId?.toString() === record.id
      && transaction.accountId.toString() === input.accountId
      && (transaction.categoryId?.toString() ?? null) === input.categoryId && transaction.date === input.date;
    if (requestId) {
      const existing = await Transaction.findOne({ requestId, spaceId }).session(session);
      if (existing) {
        if (matches(existing) && existing.amountMinor === amountMinor) return currentView();
        throw new ApiError(409, 'REQUEST_CONFLICT', 'Este intento ya se procesó con datos distintos.');
      }
    }
    if (record.state === 'CANCELLED') throw closed();
    if (!asRecipient && record.state === 'PAID') {
      if (!requestId && matches(await Transaction.findOne({ _id: record.transactionId, spaceId }).session(session))) {
        return currentView();
      }
      throw closed();
    }

    const previous = asRecipient ? record.otherLedgerPaidMinor ?? 0 : paidAmount(record);
    const target = asRecipient ? record.totalMinor - record.shareMinor : record.shareMinor;
    const remaining = target - previous;
    if (remaining <= 0) throw closed();
    const amount = amountMinor ?? remaining;
    if (amount > remaining || (!record.shared && amount !== remaining)) {
      throw new ApiError(400, 'INVALID_PAYMENT_AMOUNT', 'El importe tiene que ser mayor a cero y no superar lo pendiente.');
    }
    const movement = { ...input, kind: 'EXPENSE', description: record.name, amountMinor: amount };
    const currency = await validateReferences(spaceId, movement, session);
    if (currency !== record.currency) {
      throw new ApiError(400, 'CURRENCY_MISMATCH', 'Elegí una cuenta con la misma moneda que el gasto.');
    }
    const paid = previous + amount;
    const full = paid === target;
    const transactionId = new mongoose.Types.ObjectId();
    if (asRecipient) {
      const reported = otherPaidAmount(record);
      record.set({
        otherLedgerPaidMinor: paid, otherLedgerPayerId: userId, otherPaidMinor: Math.max(paid, reported),
        otherPaidDate: paid >= reported ? input.date : record.otherPaidDate,
      });
    } else {
      record.set({ state: full ? 'PAID' : 'PENDING', paidDate: input.date, paidMinor: paid, transactionId });
    }
    await record.save({ session });
    const reservation = await applyPaymentToReservation(reservationScope, amount, session);
    await Transaction.create([{
      _id: transactionId, ...movement, currency, spaceId, authorId: userId,
      requestId: requestId ?? randomUUID(), plannedPaymentId: record.id,
    }], { session });
    await audit(session, userId, spaceId, 'transactions:create', transactionId);
    await audit(session, userId, record.spaceId, asRecipient ? 'planning:record_recipient_payment'
      : full ? 'planning:mark_paid' : 'planning:record_partial_payment', record.id);
    return paymentView(record, today, asRecipient ? undefined : reservation);
  });
}

export async function changeOtherPayment({ spaceId, userId, today }, targetId, { date, amountMinor }, asRecipient = false) {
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
    const share = record.totalMinor - record.shareMinor;
    const paid = date ? amountMinor ?? share : 0;
    if (paid > share) throw new ApiError(400, 'INVALID_PAYMENT_AMOUNT', 'El importe no puede superar la parte acordada.');
    if (paid < (record.otherLedgerPaidMinor ?? 0)) {
      throw new ApiError(409, 'RECIPIENT_PAYMENT_RECORDED', 'El importe no puede ser menor a los pagos ya registrados en Movimientos.');
    }
    if ((record.otherPaidDate ?? null) === date && otherPaidAmount(record) === paid) return;
    record.otherPaidDate = date ?? undefined;
    record.otherPaidMinor = paid;
    await record.save({ session });
    await audit(session, userId, record.spaceId, date ? 'planning:record_other_payment' : 'planning:clear_other_payment', record.id);
  });
}
