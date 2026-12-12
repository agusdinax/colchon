import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { FinancialSpace, Session, User, AuditLog } from '../models/index.js';
import { ApiError } from '../middleware/errors.js';

const derive = promisify(scrypt);
const SCRYPT = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const SESSION_AGE = 7 * 24 * 60 * 60 * 1000;
const COOKIE_PATTERN = /^[a-f0-9]{64}$/;
const digest = token => createHash('sha256').update(token).digest('hex');

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await derive(password, salt, 64, SCRYPT);
  return salt.toString('hex') + ':' + key.toString('hex');
}

export async function verifyPassword(password, hash) {
  const [salt, encoded] = (hash ?? '00000000000000000000000000000000:' + '00'.repeat(64)).split(':');
  const key = await derive(password, Buffer.from(salt, 'hex'), 64, SCRYPT);
  return Boolean(hash && timingSafeEqual(key, Buffer.from(encoded, 'hex')));
}

export function sessions(config) {
  const name = config.production ? '__Host-colchon' : 'colchon';
  const options = { httpOnly: true, sameSite: 'lax', secure: config.production, path: '/' };
  return {
    async issue(userId, req, res, dbSession) {
      const token = randomBytes(32).toString('hex');
      const expiresAt = new Date(Date.now() + SESSION_AGE);
      const previous = readToken(req);
      if (previous) await Session.deleteOne({ digest: digest(previous) }).session(dbSession);
      await Session.create([{ digest: digest(token), userId, expiresAt }], { session: dbSession });
      return () => res.cookie(name, token, { ...options, expires: expiresAt });
    },
    async authenticate(req, res, next) {
      const token = readToken(req);
      const session = token && await Session.findOne({ digest: digest(token), expiresAt: { $gt: new Date() } });
      const user = session && await User.findById(session.userId);
      if (!user) throw new ApiError(401, 'UNAUTHENTICATED', 'Ingresá para continuar.');
      const space = await FinancialSpace.findOne({ ownerId: user.id, kind: 'PERSONAL' });
      if (!space) throw new ApiError(403, 'FORBIDDEN', 'Tu espacio personal no está disponible.');
      Object.assign(req, { user, space, session });
      next();
    },
    clear(res) { res.clearCookie(name, options); },
  };

  function readToken(req) {
    const token = req.headers.cookie?.split(';').map(value => value.trim()).find(value => value.startsWith(name + '='))?.slice(name.length + 1);
    return COOKIE_PATTERN.test(token ?? '') ? token : null;
  }
}

export const audit = (session, actorId, spaceId, action, targetId) =>
  AuditLog.create([{ actorId, spaceId, action, targetId }], { session });
