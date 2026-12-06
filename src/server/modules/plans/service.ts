import { NotFoundError } from '../../shared/errors';
import { getPlanById, listPlans, updatePlanPrice } from './repository';

export function getPlans() {
  return listPlans();
}

export async function updatePlan(id: number, priceCents: number) {
  const plan = await getPlanById(id);
  if (!plan) throw new NotFoundError('Plan no encontrado');

  await updatePlanPrice(id, priceCents);
  const plans = await listPlans();
  const updated = plans.find((item) => item.id === id);
  if (!updated) throw new NotFoundError('Plan no encontrado');
  return updated;
}
