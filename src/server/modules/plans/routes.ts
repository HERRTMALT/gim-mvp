import { Router } from 'express';
import { planUpdateSchema } from '../../../shared/schemas';
import { NotFoundError } from '../../shared/errors';
import { parseBody, parseId } from '../../shared/validation';
import { getPlanById, listPlans, updatePlanPrice } from './repository';

export const plansRouter = Router();

plansRouter.get('/', async (_request, response) => {
  response.json({ plans: await listPlans() });
});

plansRouter.patch('/:id', async (request, response) => {
  const id = parseId(request.params.id);
  const plan = await getPlanById(id);
  if (!plan) throw new NotFoundError('Plan no encontrado');

  const { priceCents } = parseBody(planUpdateSchema, request.body);
  await updatePlanPrice(id, priceCents);
  const plans = await listPlans();
  response.json({ plan: plans.find((item) => item.id === id) });
});
