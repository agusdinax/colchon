import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import mongoose from 'mongoose';
import { rateLimit } from 'express-rate-limit';
import { cardRoutes } from './modules/cards.routes.js';
import { authRoutes } from './modules/auth.routes.js';
import { planningRoutes } from './modules/planning.routes.js';
import { ledgerRoutes } from './modules/ledger.routes.js';
import { ApiError, errorHandler } from './middleware/errors.js';
import { sessions } from './services/security.js';

const web = fileURLToPath(new URL('../../web/dist', import.meta.url));
const readMethods = new Set(['GET', 'HEAD', 'OPTIONS']);

export function createApp(config) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);
  // Express resolves the client IP using X-Forwarded-For in trusted proxy mode.
  const rateLimitValidation = { forwardedHeader: !config.trustProxy };
  app.use(helmet({
    strictTransportSecurity: config.production ? undefined : false,
    contentSecurityPolicy: { directives: {
      connectSrc: ["'self'"], styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'data:'], upgradeInsecureRequests: config.production ? [] : null,
    } }
  }));
  app.get('/health', async (req, res) => {
    if (mongoose.connection.readyState !== 1) return res.status(503).json({ status: 'unavailable' });
    res.json({ status: 'ok' });
  });
  app.use('/api', (req, res, next) => {
    res.set({ 'Cache-Control': 'no-store', 'X-Request-Id': randomUUID() });
    if (!readMethods.has(req.method)) {
      // Browsers cannot override Origin or add this header across origins without CORS.
      const origin = req.get('Origin');
      if (!origin || (origin !== config.origin && origin !== config.lanOrigin) || req.get('X-Colchon-Request') !== '1') {
        return next(new ApiError(403, 'INVALID_ORIGIN', 'El origen de la solicitud no es válido.'));
      }
      if (req.method !== 'DELETE' && !req.is('application/json')) {
        return next(new ApiError(415, 'INVALID_CONTENT_TYPE', 'Usá una solicitud JSON.'));
      }
    }
    next();
  }, rateLimit({
    limit: config.testing ? 2_000 : 240, windowMs: 60_000, standardHeaders: 'draft-8', legacyHeaders: false,
    validate: rateLimitValidation,
    message: { code: 'RATE_LIMITED', message: 'Hay demasiadas solicitudes. Volvé a intentar en un minuto.' },
  }), express.json({ limit: '16kb', strict: true, inflate: false }));
  const sessionHandlers = sessions(config);
  app.use('/api/auth', authRoutes(sessionHandlers, rateLimitValidation));
  app.use('/api/cards', cardRoutes(sessionHandlers));
  app.use('/api/planning', planningRoutes(sessionHandlers));
  app.use('/api', ledgerRoutes(sessionHandlers));
  app.use('/api', (req, res, next) => next(new ApiError(404, 'NOT_FOUND', 'La ruta no existe.')));
  if (existsSync(web)) {
    app.use(express.static(web, { index: false }));
    app.get('/{*path}', (req, res, next) => {
      if (!req.accepts('html') || req.path.includes('.')) return next();
      res.set('Cache-Control', 'no-cache').sendFile(web + '/index.html');
    });
  }
  app.use(errorHandler);
  return app;
}
