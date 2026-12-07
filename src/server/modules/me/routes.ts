import { Router } from 'express';
import { profile, routine, routines } from './controller';

export const meRouter = Router();

meRouter.get('/profile', profile);
meRouter.get('/routines', routines);
meRouter.get('/routines/:id', routine);
