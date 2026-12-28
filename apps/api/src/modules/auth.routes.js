import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import mongoose from 'mongoose';
import { Category, FinancialAccount, FinancialSpace, Session, User } from '../models/index.js';
import { ApiError, validate } from '../middleware/errors.js';
import { audit, hashPassword, verifyPassword } from '../services/security.js';
import { credentials, ID, PASSWORD, profile, register } from './validation.js';

const defaults = [
  ['Supermercado', 'EXPENSE'], ['Hogar', 'EXPENSE'], ['Transporte', 'EXPENSE'],
  ['Salidas', 'EXPENSE'], ['Salud', 'EXPENSE'], ['Otros gastos', 'EXPENSE'],
  ['Sueldo', 'INCOME'], ['Otros ingresos', 'INCOME'],
];

const publicUser = ({ id, name, email, theme, currency, timeZone }) => ({ id, name, email, theme, currency, timeZone });
const authLimit = (limit, rateLimitValidation) => rateLimit({
  limit, windowMs: 15 * 60 * 1000, standardHeaders: 'draft-8', legacyHeaders: false,
  validate: rateLimitValidation,
  message: { code: 'RATE_LIMITED', message: 'Esperá unos minutos antes de volver a intentar.' }
});

export function authRoutes(sessions, rateLimitValidation) {
  const router = Router();
  const signInLimit = authLimit(25, rateLimitValidation);
  const passwordLimit = authLimit(8, rateLimitValidation);
  router.post('/register', authLimit(10, rateLimitValidation), async (req, res) => {
    const { name, email, password } = validate(register, req.body);
    const passwordHash = await hashPassword(password);
    const setCookie = await mongoose.connection.transaction(async session => {
      const [user] = await User.create([{ name, email, passwordHash }], { session });
      const [space] = await FinancialSpace.create([{ ownerId: user.id, name: 'Personal', kind: 'PERSONAL' }], { session });
      await FinancialAccount.create([{ spaceId: space.id, name: 'Efectivo', kind: 'CASH', currency: 'ARS', openingMinor: 0 }], { session });
      await Category.insertMany(defaults.map(([name, kind]) => ({ spaceId: space.id, name, kind })), { session });
      await audit(session, user.id, space.id, 'auth:register', user.id);
      return sessions.issue(user.id, req, res, session);
    });
    setCookie();
    res.status(201).json({ ok: true });
  });
  router.post('/login', signInLimit, async (req, res) => {
    const { email, password } = validate(credentials, req.body);
    const user = await User.findOne({ email }).select('+passwordHash');
    if (!await verifyPassword(password, user?.passwordHash)) {
      throw new ApiError(401, 'INVALID_CREDENTIALS', 'El correo o la contraseña son incorrectos.');
    }
    const setCookie = await mongoose.connection.transaction(async session => {
      const current = await User.findOne({ _id: user.id, passwordHash: user.passwordHash }).session(session);
      if (!current) throw new ApiError(401, 'INVALID_CREDENTIALS', 'El correo o la contraseña son incorrectos.');
      // A concurrent password change must conflict with session issuance.
      await User.updateOne({ _id: user.id }, { $currentDate: { updatedAt: true } }, { session, timestamps: false });
      const space = await FinancialSpace.findOne({ ownerId: user.id }).session(session);
      await audit(session, user.id, space.id, 'auth:login', user.id);
      return sessions.issue(user.id, req, res, session);
    });
    setCookie();
    res.json({ ok: true });
  });
  router.use(sessions.authenticate);
  router.get('/me', (req, res) => res.json({ user: publicUser(req.user), space: { name: req.space.name } }));
  router.patch('/me', async (req, res) => {
    const input = validate(profile, req.body);
    const user = await User.findByIdAndUpdate(req.user.id, input, { returnDocument: 'after' });
    res.json({ user: publicUser(user), space: { name: req.space.name } });
  });
  router.get('/sessions', async (req, res) => {
    const items = await Session.find({ userId: req.user.id, expiresAt: { $gt: new Date() } }).sort({ createdAt: -1 }).limit(100);
    res.json(items.map(item => ({ id: item.id, createdAt: item.createdAt, current: item.id === req.session.id })));
  });
  router.delete('/sessions/:id', async (req, res) => {
    const id = validate(ID, req.params.id);
    await mongoose.connection.transaction(async session => {
      const removed = await Session.findOneAndDelete({ _id: id, userId: req.user.id }, { session });
      if (!removed) throw new ApiError(404, 'NOT_FOUND', 'La sesión ya no está disponible.');
      await audit(session, req.user.id, req.space.id, 'sessions:revoke', id);
    });
    if (id === req.session.id) sessions.clear(res);
    res.sendStatus(204);
  });
  router.post('/logout', async (req, res) => {
    await req.session.deleteOne();
    sessions.clear(res);
    res.sendStatus(204);
  });
  router.post('/password', passwordLimit, async (req, res) => {
    const input = validate(z.strictObject({ current: PASSWORD, replacement: PASSWORD }), req.body);
    const user = await User.findById(req.user.id).select('+passwordHash');
    if (!await verifyPassword(input.current, user?.passwordHash)) {
      throw new ApiError(400, 'INVALID_PASSWORD', 'La contraseña actual es incorrecta.');
    }
    const passwordHash = await hashPassword(input.replacement);
    const setCookie = await mongoose.connection.transaction(async session => {
      const result = await User.updateOne({ _id: user.id, passwordHash: user.passwordHash }, { passwordHash }, { session });
      if (!result.matchedCount) throw new ApiError(409, 'CONFLICT', 'La contraseña cambió. Volvé a ingresar.');
      await Session.deleteMany({ userId: user.id }).session(session);
      await audit(session, user.id, req.space.id, 'auth:password_change', user.id);
      return sessions.issue(user.id, req, res, session);
    });
    setCookie();
    res.sendStatus(204);
  });
  return router;
}
