import mongoose from 'mongoose';
import { CreditCard, PlannedPayment, PlanningShare } from '../models/index.js';
import { ApiError } from '../middleware/errors.js';
import { insertPlannedPayment, paymentView } from './planning.js';
import { shareForOwner } from './planning-sharing.js';
import { audit } from './security.js';

const activeStates = ['PENDING', 'PAID'];
const notFound = () => new ApiError(404, 'NOT_FOUND', 'La tarjeta o el gasto no están disponibles.');
const duplicate = () => new ApiError(409, 'STATEMENT_EXISTS', 'La tarjeta ya tiene un resumen para ese mes. Abrilo desde Tarjetas.');

export const cardView = ({ id, name, description, issuer, lastFour, currency, closingDay, dueDay }) =>
  ({ id, name, description: description ?? '', issuer, lastFour, currency, closingDay, dueDay });

export async function listCards({ spaceId, today }, statementMonth) {
  return mongoose.connection.transaction(async session => {
    const cards = await CreditCard.find({ spaceId }).sort({ name: 1 }).limit(100).session(session);
    const statements = await PlannedPayment.find({
      spaceId, statementMonth, cardId: { $in: cards.map(card => card._id) },
    }).sort({ _id: -1 }).session(session);
    const byCard = new Map();
    for (const record of statements) {
      const key = String(record.cardId);
      const current = byCard.get(key);
      if (!current || (current.state === 'CANCELLED' && record.state !== 'CANCELLED')) byCard.set(key, record);
    }
    const shares = await PlanningShare.find({
      spaceId, paymentId: { $in: [...byCard.values()].map(record => record._id) },
    }).session(session);
    const invitations = new Map(shares.map(share => [String(share.paymentId), shareForOwner(share)]));
    return cards.map(card => {
      const record = byCard.get(card.id);
      return {
        ...cardView(card),
        statement: record ? { ...paymentView(record, today), invitation: invitations.get(record.id) } : null,
      };
    });
  }, { readConcern: { level: 'snapshot' } });
}

export async function saveCard({ spaceId, userId }, input, id) {
  return mongoose.connection.transaction(async session => {
    if (id) {
      const card = await CreditCard.findOneAndUpdate({ _id: id, spaceId }, input, { session, returnDocument: 'after' });
      if (!card) throw notFound();
      await audit(session, userId, spaceId, 'cards:update', card.id);
      return cardView(card);
    }
    const [card] = await CreditCard.create([{ ...input, spaceId }], { session });
    await audit(session, userId, spaceId, 'cards:create', card.id);
    return cardView(card);
  });
}

export async function connectStatement(context, cardId, input) {
  const { spaceId, userId, today } = context;
  const { statementMonth } = input;
  try {
    return await mongoose.connection.transaction(async session => {
      const card = await CreditCard.findOne({ _id: cardId, spaceId }).session(session);
      if (!card) throw notFound();
      const statement = { cardId: card._id, statementMonth };
      const current = await PlannedPayment.findOne({ ...statement, spaceId, state: { $in: activeStates } }).session(session);
      if (current) {
        if (current.id === input.paymentId) return paymentView(current, today);
        throw duplicate();
      }

      if (input.paymentId) {
        const record = await PlannedPayment.findOne({
          _id: input.paymentId, spaceId, state: { $in: activeStates },
        }).session(session);
        if (!record) throw notFound();
        if (record.cardId) throw new ApiError(409, 'PAYMENT_LINKED', 'Ese gasto ya está vinculado a otro resumen.');
        if (record.currency !== card.currency) {
          throw new ApiError(400, 'CARD_CURRENCY_MISMATCH', 'Elegí un gasto en la misma moneda que la tarjeta.');
        }
        record.set(statement);
        await record.save({ session });
        await audit(session, userId, spaceId, 'cards:link_statement', record.id);
        return paymentView(record, today);
      }

      const record = await insertPlannedPayment(context, {
        name: 'Resumen de ' + card.name, description: input.description, currency: card.currency,
        totalMinor: input.totalMinor, shared: input.shared, payWith: input.payWith, otherMinor: input.otherMinor, inviteEmail: input.inviteEmail,
        dueDate: input.dueDate, reminderDays: input.reminderDays,
      }, session, statement);
      await audit(session, userId, spaceId, 'cards:plan_statement', record.id);
      return paymentView(record, today);
    });
  } catch (error) {
    if (error.code === 11000) throw duplicate();
    throw error;
  }
}
