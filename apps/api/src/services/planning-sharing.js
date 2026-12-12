import mongoose from 'mongoose';
import { PlannedPayment, PlanningShare, User } from '../models/index.js';
import { ApiError } from '../middleware/errors.js';
import { MONTHLY_PAYMENT_LIMIT, paymentsInMonth } from './planning.js';
import { audit } from './security.js';

const unavailable = () => new ApiError(404, 'NOT_FOUND', 'La invitación o el gasto no están disponibles.');
export const shareForOwner = item => ({ recipientEmail: item.recipientEmail, state: item.state });

export async function invite({ spaceId, userId, email, name }, paymentId, recipientEmail) {
  if (email === recipientEmail) throw new ApiError(400, 'SELF_INVITE', 'Ingresá el correo de la otra persona.');
  return mongoose.connection.transaction(async session => {
    // Updating the payment serializes invitations with changes to the split.
    const payment = await PlannedPayment.findOneAndUpdate(
      { _id: paymentId, spaceId }, { $inc: { sharingRevision: 1 } }, { session },
    );
    if (!payment) throw unavailable();
    if (!payment.shared || payment.state === 'CANCELLED') {
      throw new ApiError(409, 'SHARE_UNAVAILABLE', 'Para invitar a alguien, el gasto tiene que estar dividido y vigente.');
    }
    const existing = await PlanningShare.findOne({ spaceId, paymentId }).session(session);
    if (existing) {
      if (existing.recipientEmail === recipientEmail && existing.state !== 'DECLINED') return shareForOwner(existing);
      throw new ApiError(409, 'SHARE_EXISTS', 'Quitá la invitación anterior para invitar de nuevo.');
    }
    const recipient = await User.findOne({ email: recipientEmail }).select('_id').session(session);
    if (!recipient) throw new ApiError(404, 'INVITE_UNAVAILABLE', 'Revisá que el correo coincida con la cuenta de Colchón de la otra persona.');
    const [share] = await PlanningShare.create([{
      spaceId, paymentId, senderName: name, recipientEmail, recipientId: recipient._id, state: 'INVITED',
    }], { session });
    await audit(session, userId, spaceId, 'planning:invite', share.id);
    return shareForOwner(share);
  });
}

export async function revokeShare({ spaceId, userId }, paymentId) {
  return mongoose.connection.transaction(async session => {
    const share = await PlanningShare.findOneAndDelete({ paymentId, spaceId }, { session });
    if (!share) throw unavailable();
    // Serialize access removal with status updates made through the invitation.
    await PlannedPayment.updateOne({ _id: paymentId, spaceId }, { $inc: { sharingRevision: 1 } }, { session });
    await audit(session, userId, spaceId, 'planning:revoke_share', share.id);
  });
}

export async function respondToShare({ userId }, invitationId, accept) {
  return mongoose.connection.transaction(async session => {
    const share = await PlanningShare.findOne({ _id: invitationId, recipientId: userId }).session(session);
    if (!share) throw unavailable();
    const state = accept ? 'ACCEPTED' : 'DECLINED';
    if (share.state === state) return;
    if (share.state !== 'INVITED') throw new ApiError(409, 'SHARE_RESPONDED', 'Ya respondiste esta invitación.');
    const payment = await PlannedPayment.findOne({ _id: share.paymentId, spaceId: share.spaceId }).session(session);
    if (!payment?.shared || payment.state === 'CANCELLED') throw unavailable();
    share.state = state;
    await share.save({ session });
    await audit(session, userId, share.spaceId, accept ? 'planning:accept_share' : 'planning:decline_share', share.id);
  });
}

const joinedPayment = [
  { $lookup: {
    from: PlannedPayment.collection.name,
    let: { payment: '$paymentId', space: '$spaceId' },
    pipeline: [{ $match: { shared: true, $expr: {
      $and: [{ $eq: ['$_id', '$$payment'] }, { $eq: ['$spaceId', '$$space'] }],
    } } }],
    as: 'payment',
  } },
  { $unwind: '$payment' },
];

export async function getPlanningMonths(spaceId, recipientId) {
  const [owned, shared] = await Promise.all([
    PlannedPayment.aggregate([
      { $match: { spaceId } },
      { $group: { _id: { month: { $substrBytes: ['$dueDate', 0, 7] }, currency: '$currency' } } },
    ]),
    PlanningShare.aggregate([
      { $match: { recipientId, state: 'ACCEPTED' } },
      ...joinedPayment,
      { $group: { _id: { month: { $substrBytes: ['$payment.dueDate', 0, 7] }, currency: '$payment.currency' } } },
    ]),
  ]);
  const months = new Map();
  for (const { _id: { month, currency } } of [...owned, ...shared]) {
    if (!months.has(month)) months.set(month, new Set());
    months.get(month).add(currency);
  }
  return [...months.entries()].sort(([a], [b]) => b.localeCompare(a))
    .map(([month, currencies]) => ({ month, currencies: [...currencies].sort() }));
}

export async function getSharedPlanning(recipientId, month) {
  const projection = {
    _id: 0, id: '$_id', senderName: 1, name: '$payment.name', dueDate: '$payment.dueDate',
    currency: '$payment.currency',
  };
  const [result] = await PlanningShare.aggregate([
    { $match: { recipientId, state: { $in: ['INVITED', 'ACCEPTED'] } } },
    ...joinedPayment,
    { $facet: {
      invitations: [
        { $match: { state: 'INVITED', 'payment.state': { $ne: 'CANCELLED' } } },
        { $sort: { createdAt: -1, _id: -1 } },
        { $limit: MONTHLY_PAYMENT_LIMIT },
        { $project: projection },
      ],
      accepted: [
        { $match: { state: 'ACCEPTED', 'payment.dueDate': paymentsInMonth(month).dueDate } },
        { $sort: { 'payment.dueDate': 1, _id: 1 } },
        { $limit: MONTHLY_PAYMENT_LIMIT },
        { $project: {
          ...projection,
          description: { $ifNull: ['$payment.description', ''] },
          totalMinor: '$payment.totalMinor',
          shareMinor: { $subtract: ['$payment.totalMinor', '$payment.shareMinor'] },
          ownerStatus: '$payment.state',
          ownerPaidDate: '$payment.paidDate',
          otherPaidDate: '$payment.otherPaidDate',
        } },
      ],
    } },
  ]);
  return result ?? { invitations: [], accepted: [] };
}
