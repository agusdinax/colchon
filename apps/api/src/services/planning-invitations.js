import mongoose from 'mongoose';
import { PlannedPayment, PlanningShare, User } from '../models/index.js';
import { ApiError } from '../middleware/errors.js';
import { audit } from './security.js';

export const shareForOwner = item => ({ recipientEmail: item.recipientEmail, state: item.state });

export async function invite({ spaceId, userId, email, name }, paymentId, recipientEmail, existingSession) {
  if (email === recipientEmail) throw new ApiError(400, 'SELF_INVITE', 'Ingresá el correo de la otra persona.');
  const save = async session => {
    // Updating the payment serializes invitations with changes to the split.
    const payment = await PlannedPayment.findOneAndUpdate(
      { _id: paymentId, spaceId }, { $inc: { sharingRevision: 1 } }, { session },
    );
    if (!payment) throw new ApiError(404, 'NOT_FOUND', 'El gasto no está disponible.');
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
    if (payment.otherLedgerPayerId && !payment.otherLedgerPayerId.equals(recipient._id)) {
      throw new ApiError(409, 'RECIPIENT_ALREADY_PAID', 'La parte compartida ya tiene pagos registrados por otra persona.');
    }
    const [share] = await PlanningShare.create([{
      spaceId, paymentId, senderName: name, recipientEmail, recipientId: recipient._id, state: 'INVITED',
    }], { session });
    await audit(session, userId, spaceId, 'planning:invite', share.id);
    return shareForOwner(share);
  };
  return existingSession ? save(existingSession) : mongoose.connection.transaction(save);
}
