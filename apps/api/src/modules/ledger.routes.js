import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { FinancialAccount, Category, PaymentReservation, Transaction } from '../models/index.js';
import { ApiError, validate } from '../middleware/errors.js';
import { accountView, categoryView, changeMovement, createMovement, dashboard, listAccountBalances, movementView } from '../services/ledger.js';
import { audit } from '../services/security.js';
import { account, accountIcon, category, categoryIcon, CURRENCY, ID, MONTH, MOVEMENT_KIND, movement, newMovement } from './validation.js';

const context = req => ({ spaceId: req.space._id, userId: req.user.id });
const pageSize = 50;
const accountLimit = 250;
const accountSides = accountId => [{ accountId }, { destinationAccountId: accountId }];

export function ledgerRoutes(sessions) {
  const router = Router();
  router.use(sessions.authenticate);
  router.get('/dashboard', async (req, res) => {
    const { month, currency } = validate(z.strictObject({ month: MONTH, currency: CURRENCY }), req.query);
    res.json(await dashboard(req.space._id, currency, month));
  });
  router.get('/accounts', async (req, res) => {
    const items = await FinancialAccount.find({ spaceId: req.space.id }).sort({ name: 1 }).limit(accountLimit);
    res.json(items.map(accountView));
  });
  router.get('/accounts/balances', async (req, res) => {
    res.json(await listAccountBalances(req.space._id, accountLimit));
  });
  router.post('/accounts', async (req, res) => {
    const input = validate(account, req.body);
    const result = await mongoose.connection.transaction(async session => {
      const [record] = await FinancialAccount.create([{ ...input, spaceId: req.space.id }], { session });
      await audit(session, req.user.id, req.space.id, 'accounts:create', record.id);
      return accountView(record);
    });
    res.status(201).json(result);
  });
  router.patch('/accounts/:id', async (req, res) => {
    const id = validate(ID, req.params.id);
    const input = validate(z.union([accountIcon, account]), req.body);
    const updated = await mongoose.connection.transaction(async session => {
      const record = await FinancialAccount.findOne({ _id: id, spaceId: req.space.id }).session(session);
      if (!record) throw new ApiError(404, 'NOT_FOUND', 'La cuenta no está disponible.');
      if (input.currency && input.currency !== record.currency && (await Transaction.exists({
        spaceId: req.space.id, deletedAt: null, $or: accountSides(id),
      }).session(session) || await PaymentReservation.exists({ spaceId: req.space.id, accountId: id }).session(session))) {
        throw new ApiError(409, 'ACCOUNT_IN_USE', 'No podés cambiar la moneda de una cuenta con movimientos.');
      }
      await audit(session, req.user.id, req.space.id, 'accounts:update', record.id);
      record.set(input);
      await record.save({ session });
      return accountView(record);
    });
    res.json(updated);
  });
  router.delete('/accounts/:id', async (req, res) => {
    const id = validate(ID, req.params.id);
    const { moveTo } = validate(z.strictObject({ moveTo: ID.optional() }), req.query);
    const spaceId = req.space._id;
    await mongoose.connection.transaction(async session => {
      const record = await FinancialAccount.findOneAndDelete({ _id: id, spaceId }, { session });
      if (!record) throw new ApiError(404, 'NOT_FOUND', 'La cuenta no está disponible.');
      if (await PaymentReservation.exists({ spaceId, accountId: id }).session(session)) {
        throw new ApiError(409, 'ACCOUNT_RESERVED', 'Esta cuenta tiene plata reservada. Cambiá la cuenta de la reserva o liberala en Planificar.');
      }
      const scope = { spaceId, deletedAt: null };
      if (moveTo) {
        const destination = await FinancialAccount.findOneAndUpdate(
          { _id: moveTo, spaceId, currency: record.currency }, { $inc: { movementRevision: 1 } }, { session }
        );
        if (!destination) throw new ApiError(409, 'INVALID_DESTINATION', 'Elegí otra cuenta de la misma moneda.');
        if (await Transaction.exists({ ...scope, $or: [
          { accountId: id, destinationAccountId: moveTo },
          { accountId: moveTo, destinationAccountId: id },
        ] }).session(session)) {
          throw new ApiError(409, 'TRANSFER_DESTINATION_IN_USE', 'Hay una transferencia entre esas cuentas. Elegí otra cuenta para trasladar los movimientos.');
        }
        await Transaction.updateMany({ ...scope, accountId: id }, { $set: { accountId: destination._id } }, { session });
        await Transaction.updateMany({ ...scope, destinationAccountId: id }, { $set: { destinationAccountId: destination._id } }, { session });
      } else if (await Transaction.exists({ ...scope, $or: accountSides(id) }).session(session)) {
        throw new ApiError(409, 'ACCOUNT_IN_USE', 'Hay movimientos en esta cuenta. Elegí otra cuenta de la misma moneda o creá una antes de eliminarla.');
      }
      await audit(session, req.user.id, spaceId, 'accounts:delete', record.id);
    });
    res.sendStatus(204);
  });
  router.get('/categories', async (req, res) => {
    const items = await Category.find({ spaceId: req.space.id }).sort({ name: 1 }).limit(500);
    res.json(items.map(categoryView));
  });
  router.post('/categories', async (req, res) => {
    const input = validate(category, req.body);
    const result = await mongoose.connection.transaction(async session => {
      const [record] = await Category.create([{ ...input, spaceId: req.space.id }], { session });
      await audit(session, req.user.id, req.space.id, 'categories:create', record.id);
      return categoryView(record);
    });
    res.status(201).json(result);
  });
  router.patch('/categories/:id', async (req, res) => {
    const id = validate(ID, req.params.id);
    const input = validate(categoryIcon, req.body);
    const updated = await mongoose.connection.transaction(async session => {
      const record = await Category.findOneAndUpdate(
        { _id: id, spaceId: req.space.id }, input, { session, returnDocument: 'after' }
      );
      if (!record) throw new ApiError(404, 'NOT_FOUND', 'La categoría no está disponible.');
      await audit(session, req.user.id, req.space.id, 'categories:update_icon', record.id);
      return categoryView(record);
    });
    res.json(updated);
  });
  router.get('/transactions', async (req, res) => {
    const query = validate(z.strictObject({
      currency: CURRENCY.optional(), month: MONTH.optional(), kind: MOVEMENT_KIND.optional(),
      planned: z.enum(['true', 'false']).optional(),
      accountId: ID.optional(), destinationAccountId: ID.optional(), categoryId: z.union([ID, z.literal('none')]).optional(),
      beforeId: ID.optional(), beforeDate: z.string().regex(/^20\d{2}-\d{2}-\d{2}$/).optional(),
    }).refine(value => Boolean(value.beforeId) === Boolean(value.beforeDate)), req.query);
    const filter = { spaceId: req.space.id, deletedAt: null };
    for (const key of ['currency', 'kind', 'destinationAccountId']) if (query[key]) filter[key] = query[key];
    if (query.accountId) filter.$and = [{ $or: accountSides(query.accountId) }];
    if (query.categoryId) filter.categoryId = query.categoryId === 'none' ? null : query.categoryId;
    if (query.planned) filter.plannedPaymentId = query.planned === 'true' ? { $ne: null } : null;
    if (query.month) filter.date = { $regex: '^' + query.month + '-' };
    if (query.beforeId) {
      filter.$or = [{ date: { $lt: query.beforeDate } }, { date: query.beforeDate, _id: { $lt: query.beforeId } }];
    }
    const records = await Transaction.find(filter).sort({ date: -1, _id: -1 }).limit(pageSize + 1);
    const items = records.slice(0, pageSize).map(movementView);
    res.json({ items, next: records.length > pageSize ? { id: items.at(-1).id, date: items.at(-1).date } : null });
  });
  router.post('/transactions', async (req, res) => {
    res.status(201).json(await createMovement(context(req), validate(newMovement, req.body)));
  });
  router.patch('/transactions/:id', async (req, res) => {
    res.json(await changeMovement(context(req), validate(ID, req.params.id), validate(movement, req.body)));
  });
  router.delete('/transactions/:id', async (req, res) => {
    await changeMovement(context(req), validate(ID, req.params.id), null);
    res.sendStatus(204);
  });
  return router;
}
