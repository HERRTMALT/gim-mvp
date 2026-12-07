import { Router } from 'express';
import {
  createTraining,
  deleteTraining,
  profile,
  routine,
  routines,
  training,
} from './controller';

export const meRouter = Router();

meRouter.get('/profile', profile);
meRouter.get('/routines', routines);
meRouter.get('/routines/:id', routine);
meRouter.get('/training', training);
meRouter.post('/training', createTraining);
meRouter.delete('/training/:id', deleteTraining);
