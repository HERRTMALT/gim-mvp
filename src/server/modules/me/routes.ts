import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { env } from '../../config/env';
import { PostgresRateLimitStore } from '../../infra/rate-limit-store';
import {
  availableGyms,
  createTraining,
  deleteMyAccount,
  deleteTraining,
  patchProfile,
  paymentInfo,
  postJoinGym,
  postLeaveGym,
  profile,
  routine,
  routines,
  training,
} from './controller';

export const meRouter = Router();

// Un socio puede registrarse solo y probar la contraseña del portal de un
// gimnasio; sin límite por IP quedaría abierta la fuerza bruta.
const joinGymLimiter = rateLimit({
  store: new PostgresRateLimitStore('member-join-gym'),
  windowMs: 15 * 60 * 1000,
  limit: env.NODE_ENV === 'test' ? 1000 : 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    error: {
      code: 'RATE_LIMITED',
      message: 'Demasiados intentos. Esperá unos minutos e intentá de nuevo.',
    },
  },
});

meRouter.get('/profile', profile);
meRouter.get('/payment-info', paymentInfo);
meRouter.patch('/profile', patchProfile);
meRouter.get('/gyms', availableGyms);
meRouter.post('/join-gym', joinGymLimiter, postJoinGym);
meRouter.post('/leave-gym', postLeaveGym);
meRouter.delete('/account', deleteMyAccount);
meRouter.get('/routines', routines);
meRouter.get('/routines/:id', routine);
meRouter.get('/training', training);
meRouter.post('/training', createTraining);
meRouter.delete('/training/:id', deleteTraining);
