import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../middleware/errors.js';
import { connectStatement, listCards, saveCard } from '../services/cards.js';
import { dateInZone, REMINDER_DAYS } from '../services/planning.js';
import { CURRENCY, DATE, ID, MONTH, paymentSplitFields } from './validation.js';

const day = z.number().int().min(1).max(31);
const details = z.strictObject({
  name: z.string().trim().min(1).max(64),
  description: z.string().trim().max(500).optional(),
  issuer: z.string().trim().max(64),
  lastFour: z.union([z.literal(''), z.string().regex(/^\d{4}$/)]),
  closingDay: day,
  dueDay: day,
});
const newCard = details.extend({ currency: CURRENCY });
const statement = z.union([
  z.strictObject({ statementMonth: MONTH, paymentId: ID }),
  z.strictObject({
    statementMonth: MONTH, dueDate: DATE,
    ...paymentSplitFields, shared: paymentSplitFields.shared.default(false), payWith: paymentSplitFields.payWith.default(''),
    description: z.string().trim().max(500), reminderDays: z.number().int().refine(value => REMINDER_DAYS.includes(value)),
  }),
]);
const context = req => ({ spaceId: req.space._id, userId: req.user.id, email: req.user.email, name: req.user.name, today: dateInZone(req.user.timeZone) });

export function cardRoutes(sessions) {
  const router = Router();
  router.use(sessions.authenticate);

  router.get('/', async (req, res) => {
    const { month } = validate(z.strictObject({ month: MONTH }), req.query);
    res.json(await listCards(context(req), month));
  });
  router.post('/', async (req, res) => {
    res.status(201).json(await saveCard(context(req), validate(newCard, req.body)));
  });
  router.patch('/:id', async (req, res) => {
    res.json(await saveCard(context(req), validate(details, req.body), validate(ID, req.params.id)));
  });
  router.post('/:id/statements', async (req, res) => {
    res.status(201).json(await connectStatement(context(req), validate(ID, req.params.id), validate(statement, req.body)));
  });
  return router;
}
