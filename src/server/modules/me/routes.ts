import { Router } from 'express';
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

meRouter.get('/profile', profile);
meRouter.get('/payment-info', paymentInfo);
meRouter.patch('/profile', patchProfile);
meRouter.get('/gyms', availableGyms);
meRouter.post('/join-gym', postJoinGym);
meRouter.post('/leave-gym', postLeaveGym);
meRouter.delete('/account', deleteMyAccount);
meRouter.get('/routines', routines);
meRouter.get('/routines/:id', routine);
meRouter.get('/training', training);
meRouter.post('/training', createTraining);
meRouter.delete('/training/:id', deleteTraining);
