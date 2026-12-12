import { Router } from 'express';
import { z } from 'zod';
import { MAX_MINOR } from '../../../../packages/domain/money.js';
import { PlannedPayment, PlanningShare } from '../models/index.js';
import { ApiError, validate } from '../middleware/errors.js';
import {
  changeOtherPayment, changePlannedPayment, createPlannedPayment, dateInZone, MONTHLY_PAYMENT_LIMIT, paymentView,
  paymentsInMonth, recordPlannedPayment, REMINDER_DAYS,
} from '../services/planning.js';
import { getPlanningMonths, getSharedPlanning, invite, respondToShare, revokeShare, shareForOwner } from '../services/planning-sharing.js';
import { CURRENCY, DATE, ID, MONTH } from './validation.js';

const payment = z.strictObject({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(500).default(''),
  currency: CURRENCY, totalMinor: z.number().int().min(1).max(MAX_MINOR),
  shared: z.boolean(), payWith: z.string().trim().max(80),
  otherMinor: z.number().int().min(1).max(MAX_MINOR).optional(),
  dueDate: DATE, reminderDays: z.number().int().refine(value => REMINDER_DAYS.includes(value)),
});
function validatePayment(body) {
  const input = validate(payment, body);
  if (input.otherMinor !== undefined && (!input.shared || input.otherMinor >= input.totalMinor)) {
    throw new ApiError(400, 'INVALID_SPLIT', 'La parte de la otra persona debe ser menor al total y mayor a cero.');
  }
  if (input.shared && input.totalMinor < 2) {
    throw new ApiError(400, 'INVALID_SPLIT', 'El total es demasiado chico para dividirlo en dos partes.');
  }
  return input;
}

const pay = z.strictObject({ accountId: ID, categoryId: ID, date: DATE });
const context = req => ({
  spaceId: req.space._id, userId: req.user.id, today: dateInZone(req.user.timeZone),
  email: req.user.email, name: req.user.name,
});
const invitation = z.strictObject({ email: z.string().trim().toLowerCase().max(254).email() });
const decision = z.strictObject({ accept: z.boolean() });
const partPayment = z.strictObject({ date: DATE.nullable() });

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
    const items = await PlannedPayment.find({ spaceId, ...paymentsInMonth(month) })
      .sort({ dueDate: 1, _id: 1 }).limit(MONTHLY_PAYMENT_LIMIT);
    const shares = await PlanningShare.find({ spaceId, paymentId: { $in: items.map(item => item._id) } });
    const sharesByPayment = new Map(shares.map(item => [String(item.paymentId), shareForOwner(item)]));
    res.json(items.map(item => ({ ...paymentView(item, today), invitation: sharesByPayment.get(item.id) })));
  });
  router.get('/shared', async (req, res) => {
    const { month } = validate(z.strictObject({ month: MONTH }), req.query);
    res.json(await getSharedPlanning(req.user._id, month));
  });
  router.post('/shared/:id/respond', async (req, res) => {
    const { accept } = validate(decision, req.body);
    await respondToShare(context(req), validate(ID, req.params.id), accept);
    res.sendStatus(204);
  });
  router.patch('/shared/:id/my-payment', async (req, res) => {
    const { date } = validate(partPayment, req.body);
    await changeOtherPayment(context(req), validate(ID, req.params.id), date, true);
    res.sendStatus(204);
  });
  router.patch('/payments/:id/other-payment', async (req, res) => {
    const { date } = validate(partPayment, req.body);
    await changeOtherPayment(context(req), validate(ID, req.params.id), date);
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
    res.status(201).json(await createPlannedPayment(context(req), validatePayment(req.body)));
  });
  router.patch('/payments/:id', async (req, res) => {
    res.json(await changePlannedPayment(context(req), validate(ID, req.params.id), validatePayment(req.body)));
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
