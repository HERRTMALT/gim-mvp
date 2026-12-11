import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { env } from '../../config/env';
import { requireAuth } from './middleware';
import {
  changePasswordHandler,
  confirmPasswordResetHandler,
  login,
  logout,
  me,
  register,
  requestPasswordResetHandler,
} from './controller';

export const authRouter = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  // En tests el límite se eleva para no interferir con los casos de bloqueo.
  limit: env.NODE_ENV === 'test' ? 1000 : 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    error: {
      code: 'RATE_LIMITED',
      message: 'Demasiados intentos. Esperá unos minutos e intentá de nuevo.',
    },
  },
});

const passwordResetLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  // En tests el límite se eleva para no interferir con los casos de reseteo.
  limit: env.NODE_ENV === 'test' ? 1000 : 5,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    error: {
      code: 'RATE_LIMITED',
      message: 'Demasiados pedidos de recuperación. Esperá unos minutos e intentá de nuevo.',
    },
  },
});

authRouter.post('/login', loginLimiter, login);
authRouter.post('/register', loginLimiter, register);
authRouter.post('/password-reset', passwordResetLimiter, requestPasswordResetHandler);
authRouter.post('/password-reset/confirm', loginLimiter, confirmPasswordResetHandler);
authRouter.post('/logout', logout);
authRouter.get('/me', requireAuth, me);
authRouter.post('/password', requireAuth, changePasswordHandler);
