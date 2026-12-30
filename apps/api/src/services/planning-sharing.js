import mongoose from 'mongoose';
import { PaymentReservation, PlannedPayment, PlanningShare } from '../models/index.js';
import { ApiError } from '../middleware/errors.js';
import { MONTHLY_PAYMENT_LIMIT, paymentsInMonth } from './planning.js';
import { audit } from './security.js';

const unavailable = () => new ApiError(404, 'NOT_FOUND', 'La invitación o el gasto no están disponibles.');
export { invite, shareForOwner } from './planning-invitations.js';

export async function revokeShare({ spaceId, userId }, paymentId) {
  return mongoose.connection.transaction(async session => {
    const share = await PlanningShare.findOneAndDelete({ paymentId, spaceId }, { session });
    if (!share) throw unavailable();
    // Serialize access removal with status updates made through the invitation.
    await PlannedPayment.updateOne({ _id: paymentId, spaceId }, { $inc: { sharingRevision: 1 } }, { session });
    await PaymentReservation.deleteOne({ shareId: share._id }).session(session);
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
        { $match: { state: 'ACCEPTED', ...(month ? { 'payment.dueDate': paymentsInMonth(month).dueDate } : {}) } },
        { $sort: { 'payment.dueDate': 1, _id: 1 } },
        { $limit: MONTHLY_PAYMENT_LIMIT },
        { $lookup: {
          from: PaymentReservation.collection.name, localField: '_id', foreignField: 'shareId', as: 'reservations',
        } },
        { $set: { reservation: { $first: '$reservations' } } },
        { $project: {
          ...projection,
          description: { $ifNull: ['$payment.description', ''] },
          totalMinor: '$payment.totalMinor',
          shareMinor: { $subtract: ['$payment.totalMinor', '$payment.shareMinor'] },
          ownerStatus: '$payment.state',
          ownerPaidDate: '$payment.paidDate',
          ownerPaidMinor: { $ifNull: ['$payment.paidMinor', { $cond: [{ $eq: ['$payment.state', 'PAID'] }, '$payment.shareMinor', 0] }] },
          otherPaidMinor: { $ifNull: ['$payment.otherPaidMinor', { $cond: [
            { $ifNull: ['$payment.otherPaidDate', false] }, { $subtract: ['$payment.totalMinor', '$payment.shareMinor'] }, 0,
          ] }] },
          otherPaidDate: '$payment.otherPaidDate',
          otherLedgerPaidMinor: { $ifNull: ['$payment.otherLedgerPaidMinor', 0] },
          reservation: {
            $cond: [{ $gt: ['$reservation.amountMinor', 0] }, {
              accountId: '$reservation.accountId', amountMinor: '$reservation.amountMinor', transferId: '$reservation.transferId',
            }, '$$REMOVE'],
          },
        } },
      ],
    } },
  ]);
  return result ?? { invitations: [], accepted: [] };
}

export function getSentPlanning(spaceId, month) {
  return PlanningShare.aggregate([
    { $match: { spaceId } },
    ...joinedPayment,
    ...(month ? [{ $match: { 'payment.dueDate': paymentsInMonth(month).dueDate } }] : []),
    { $sort: { 'payment.dueDate': 1, _id: 1 } },
    { $limit: MONTHLY_PAYMENT_LIMIT },
    { $project: {
      _id: 0, id: '$_id', paymentId: 1, recipientEmail: 1, state: 1,
      name: '$payment.name', dueDate: '$payment.dueDate', currency: '$payment.currency',
    } },
  ]);
}
