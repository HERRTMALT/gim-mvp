import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { requireAuth } from './middleware';
import { login, logout, me } from './controller';

export const authRouter = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    error: {
      code: 'RATE_LIMITED',
      message: 'Demasiados intentos. Esperá unos minutos e intentá de nuevo.',
    },
  },
});

authRouter.post('/login', loginLimiter, login);
authRouter.post('/logout', logout);
authRouter.get('/me', requireAuth, me);
