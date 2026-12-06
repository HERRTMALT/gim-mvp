import { Router } from 'express';
import { listPlans, patchPlan } from './controller';

export const plansRouter = Router();

plansRouter.get('/', listPlans);
plansRouter.patch('/:id', patchPlan);
