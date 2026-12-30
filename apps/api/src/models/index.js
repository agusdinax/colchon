import mongoose from 'mongoose';
import { ACCOUNT_ICONS, CATEGORY_ICONS } from '../../../../packages/domain/category-icons.js';

const { Schema } = mongoose;
const objectId = Schema.Types.ObjectId;
const ref = { type: objectId, required: true };
const options = { timestamps: true, strict: 'throw', versionKey: false };
const model = (name, fields, indexes = []) => {
  const schema = new Schema(fields, options);
  for (const [keys, settings] of indexes) schema.index(keys, settings);
  return mongoose.model(name, schema);
};

export const User = model('User', {
  email: { type: String, required: true, unique: true },
  passwordHash: { type: String, required: true, select: false },
  name: { type: String, required: true },
  theme: { type: String, enum: ['system', 'light', 'dark'], default: 'system' },
  currency: { type: String, enum: ['ARS', 'USD', 'USDT'], default: 'ARS' },
  timeZone: { type: String, default: 'America/Argentina/Buenos_Aires' }
});

export const Session = model('Session', {
  digest: { type: String, required: true, unique: true },
  userId: ref,
  expiresAt: { type: Date, required: true, expires: 0 },
}, [[{ userId: 1, createdAt: -1 }]]);

export const FinancialSpace = model('FinancialSpace', {
  ownerId: { ...ref, unique: true }, name: String, kind: { type: String, enum: ['PERSONAL'] }, planningRevision: Number
});

export const FinancialAccount = model('FinancialAccount', {
  spaceId: ref, name: String, currency: String, openingMinor: Number, movementRevision: Number, kind: String,
  icon: { type: String, enum: ACCOUNT_ICONS }
}, [[{ spaceId: 1, createdAt: 1 }]]);

export const Category = model('Category', {
  spaceId: ref, name: String, kind: String, icon: { type: String, enum: CATEGORY_ICONS }
}, [[{ spaceId: 1, kind: 1, name: 1 }, { unique: true }]]);

export const Transaction = model('Transaction', {
  spaceId: ref, authorId: ref, accountId: ref, destinationAccountId: objectId, categoryId: objectId, kind: String,
  currency: String, amountMinor: Number, date: String, description: String,
  requestId: { type: String, required: true }, requestFingerprint: String, plannedPaymentId: objectId, reservationRevision: Number, deletedAt: Date,
  convertedReservationAccountId: objectId,
}, [
  [{ spaceId: 1, requestId: 1 }, { unique: true }],
  [{ spaceId: 1, deletedAt: 1, date: -1, _id: -1 }],
  [{ spaceId: 1, currency: 1, deletedAt: 1 }],
]);

export const CreditCard = model('CreditCard', {
  spaceId: ref, name: String, description: String, issuer: String, lastFour: String, currency: String, closingDay: Number, dueDay: Number,
}, [[{ spaceId: 1, name: 1 }, { unique: true }]]);

export const PlannedPayment = model('PlannedPayment', {
  spaceId: ref, authorId: ref, name: String, description: String, currency: String, totalMinor: Number, shareMinor: Number,
  splitMode: { type: String, enum: ['EQUAL', 'CUSTOM'] },
  shared: Boolean, payWith: String, dueDate: String, reminderDays: Number, remindOn: String,
  state: { type: String, enum: ['PENDING', 'PAID', 'CANCELLED'] },
  paidDate: String, paidMinor: Number, otherPaidDate: String, otherPaidMinor: Number, otherLedgerPaidMinor: Number, otherLedgerPayerId: objectId, transactionId: objectId, sharingRevision: Number,
  cardId: objectId, statementMonth: String,
}, [
  [{ spaceId: 1, dueDate: 1, _id: 1 }],
  [{ spaceId: 1, state: 1, remindOn: 1, dueDate: 1 }],
  [{ spaceId: 1, statementMonth: 1, cardId: 1 }, {
    unique: true, partialFilterExpression: { cardId: { $exists: true }, state: { $in: ['PENDING', 'PAID'] } },
  }],
]);

export const PlanningShare = model('PlanningShare', {
  spaceId: ref, paymentId: { ...ref, unique: true }, recipientId: ref,
  senderName: { type: String, required: true }, recipientEmail: { type: String, required: true },
  state: { type: String, enum: ['INVITED', 'ACCEPTED', 'DECLINED'], required: true },
}, [[{ recipientId: 1, state: 1, createdAt: -1 }]]);

export const PaymentReservation = model('PaymentReservation', {
  spaceId: ref, paymentId: ref, accountId: ref, shareId: objectId, transferId: objectId,
  amountMinor: { type: Number, required: true },
}, [
  [{ spaceId: 1, paymentId: 1 }, { unique: true }],
  [{ spaceId: 1, accountId: 1 }],
  [{ spaceId: 1, transferId: 1 }],
  [{ shareId: 1 }, { sparse: true }],
]);

export const AuditLog = model('AuditLog', {
  actorId: ref, spaceId: ref, action: String, targetId: ref
}, [[{ spaceId: 1, createdAt: -1 }]]);

export const models = [User, Session, FinancialSpace, FinancialAccount, Category, Transaction, CreditCard, PlannedPayment, PlanningShare, PaymentReservation, AuditLog];
