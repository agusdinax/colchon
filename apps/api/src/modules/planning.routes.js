import { MAX_MINOR } from '../../../../packages/domain/money.js';
import { Router } from 'express';
import { z } from 'zod';
import mongoose from 'mongoose';
import { PaymentReservation, PlannedPayment, PlanningShare } from '../models/index.js';
import { validate } from '../middleware/errors.js';
import {
  changeOtherPayment, changePaymentReceipt, changePaymentReservation, changePlannedPayment, createPlannedPayment, dateInZone, listPaymentReceipts, MONTHLY_PAYMENT_LIMIT, paymentView,
  paymentsInMonth, recordPlannedPayment, REMINDER_DAYS,
} from '../services/planning.js';
import { getPlanningMonths, getSentPlanning, getSharedPlanning, invite, respondToShare, revokeShare, shareForOwner } from '../services/planning-sharing.js';
import { CURRENCY, DATE, ID, MONTH, inviteEmail, optionalCategory, paymentSplitFields } from './validation.js';

const payment = z.strictObject({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(500).default(''),
  currency: CURRENCY, ...paymentSplitFields,
  dueDate: DATE, reminderDays: z.number().int().refine(value => REMINDER_DAYS.includes(value)),
});
const amount = z.number().int().positive().max(MAX_MINOR);
const reservation = z.strictObject({ accountId: ID, amountMinor: amount, transferId: ID.optional() });
const receipt = z.strictObject({ accountId: ID, categoryId: optionalCategory, date: DATE, amountMinor: amount });
const convertReceipt = z.strictObject({ accountId: ID });
const pay = receipt.extend({ amountMinor: amount.optional(), requestId: z.uuid().optional() })
  .refine(input => input.amountMinor === undefined || input.requestId !== undefined);
const context = req => ({
  spaceId: req.space._id, userId: req.user.id, today: dateInZone(req.user.timeZone),
  email: req.user.email, name: req.user.name,
});
const invitation = z.strictObject({ email: inviteEmail });
const decision = z.strictObject({ accept: z.boolean() });
const partPayment = z.strictObject({ date: DATE.nullable(), amountMinor: amount.optional() })
  .refine(input => input.date !== null || input.amountMinor === undefined);

export function planningRoutes(sessions) {
  const router = Router();
  router.use(sessions.authenticate);
  router.get('/alerts', async (req, res) => {
    const { spaceId, today } = context(req);
    const filter = { spaceId, state: 'PENDING', remindOn: { $lte: today } };
    const [items, total] = await Promise.all([
      PlannedPayment.find(filter).sort({ dueDate: 1, _id: 1 }).limit(5),
      PlannedPayment.countDocuments(filter),
    ]);
    res.json({ items: items.map(item => paymentView(item, today)), total });
  });
  router.get('/months', async (req, res) => {
    res.json(await getPlanningMonths(req.space._id, req.user._id));
  });
  router.get('/payments', async (req, res) => {
    const { month } = validate(z.strictObject({ month: MONTH }), req.query);
    const { spaceId, today } = context(req);
    const result = await mongoose.connection.transaction(async session => {
      const items = await PlannedPayment.find({ spaceId, ...paymentsInMonth(month) })
        .sort({ dueDate: 1, _id: 1 }).limit(MONTHLY_PAYMENT_LIMIT).session(session);
      const scope = { spaceId, paymentId: { $in: items.map(item => item._id) } };
      const shares = await PlanningShare.find(scope).session(session);
      const reservations = await PaymentReservation.find(scope).session(session);
      const sharesByPayment = new Map(shares.map(item => [String(item.paymentId), shareForOwner(item)]));
      const reservationsByPayment = new Map(reservations.map(item => [String(item.paymentId), item]));
      return items.map(item => ({
        ...paymentView(item, today, reservationsByPayment.get(item.id)), invitation: sharesByPayment.get(item.id),
      }));
    }, { readConcern: { level: 'snapshot' } });
    res.json(result);
  });
  router.get('/shared', async (req, res) => {
    const { month } = validate(z.strictObject({ month: MONTH.optional() }), req.query);
    const [received, sent] = await Promise.all([
      getSharedPlanning(req.user._id, month), getSentPlanning(req.space._id, month),
    ]);
    res.json({ ...received, sent });
  });
  router.post('/shared/:id/respond', async (req, res) => {
    const { accept } = validate(decision, req.body);
    await respondToShare(context(req), validate(ID, req.params.id), accept);
    res.sendStatus(204);
  });
  for (const [path, recipient] of [['/payments/:id/receipts', false], ['/shared/:id/receipts', true]]) {
    router.get(path, async (req, res) => {
      res.json(await listPaymentReceipts(context(req), validate(ID, req.params.id), recipient));
    });
    router.patch(path + '/:receiptId', async (req, res) => {
      await changePaymentReceipt(context(req), validate(ID, req.params.id), validate(ID, req.params.receiptId),
        { mode: 'edit', input: validate(receipt, req.body) }, recipient);
      res.sendStatus(204);
    });
    router.delete(path + '/:receiptId', async (req, res) => {
      await changePaymentReceipt(context(req), validate(ID, req.params.id), validate(ID, req.params.receiptId),
        { mode: 'delete' }, recipient);
      res.sendStatus(204);
    });
    router.post(path + '/:receiptId/reservation', async (req, res) => {
      await changePaymentReceipt(context(req), validate(ID, req.params.id), validate(ID, req.params.receiptId),
        { mode: 'reserve', input: validate(convertReceipt, req.body) }, recipient);
      res.sendStatus(204);
    });
  }
  for (const [path, recipient] of [['/payments/:id/reservation', false], ['/shared/:id/reservation', true]]) {
    router.put(path, async (req, res) => {
      await changePaymentReservation(context(req), validate(ID, req.params.id), validate(reservation, req.body), recipient);
      res.sendStatus(204);
    });
    router.delete(path, async (req, res) => {
      await changePaymentReservation(context(req), validate(ID, req.params.id), null, recipient);
      res.sendStatus(204);
    });
  }
  router.post('/shared/:id/pay', async (req, res) => {
    await recordPlannedPayment(context(req), validate(ID, req.params.id), validate(pay, req.body), true);
    res.sendStatus(204);
  });
  router.patch('/shared/:id/my-payment', async (req, res) => {
    const input = validate(partPayment, req.body);
    await changeOtherPayment(context(req), validate(ID, req.params.id), input, true);
    res.sendStatus(204);
  });
  router.patch('/payments/:id/other-payment', async (req, res) => {
    const input = validate(partPayment, req.body);
    await changeOtherPayment(context(req), validate(ID, req.params.id), input);
    res.sendStatus(204);
  });
  router.post('/payments/:id/share', async (req, res) => {
    const { email } = validate(invitation, req.body);
    res.status(201).json(await invite(context(req), validate(ID, req.params.id), email));
  });
  router.delete('/payments/:id/share', async (req, res) => {
    await revokeShare(context(req), validate(ID, req.params.id));
    res.sendStatus(204);
  });
  router.post('/payments', async (req, res) => {
    res.status(201).json(await createPlannedPayment(context(req), validate(payment, req.body)));
  });
  router.patch('/payments/:id', async (req, res) => {
    res.json(await changePlannedPayment(context(req), validate(ID, req.params.id), validate(payment, req.body)));
  });
  router.delete('/payments/:id', async (req, res) => {
    await changePlannedPayment(context(req), validate(ID, req.params.id), null);
    res.sendStatus(204);
  });
  router.post('/payments/:id/pay', async (req, res) => {
    res.json(await recordPlannedPayment(context(req), validate(ID, req.params.id), validate(pay, req.body)));
  });
  return router;
}
