import type { Request, Response } from 'express';
import { planUpdateSchema } from '../../../shared/schemas';
import { parseBody, parseId } from '../../shared/validation';
import { getPlans, updatePlan } from './service';

export async function listPlans(_request: Request, response: Response): Promise<void> {
  response.json({ plans: await getPlans() });
}

export async function patchPlan(request: Request, response: Response): Promise<void> {
  const id = parseId(request.params.id);
  const { priceCents } = parseBody(planUpdateSchema, request.body);
  response.json({ plan: await updatePlan(id, priceCents) });
}
