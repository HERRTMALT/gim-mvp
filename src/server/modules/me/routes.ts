import { Router } from 'express';
import {
  createTraining,
  deleteTraining,
  patchProfile,
  postJoinGym,
  profile,
  routine,
  routines,
  training,
} from './controller';

export const meRouter = Router();

meRouter.get('/profile', profile);
meRouter.patch('/profile', patchProfile);
meRouter.post('/join-gym', postJoinGym);
meRouter.get('/routines', routines);
meRouter.get('/routines/:id', routine);
meRouter.get('/training', training);
meRouter.post('/training', createTraining);
meRouter.delete('/training/:id', deleteTraining);
