import { execute, queryAll, queryOne } from '../../infra/db';
import { getDefaultGymId } from '../../infra/db/tenant';
import { mapPlan, type PlanRow } from '../../shared/mappers';

export async function listPlans() {
  const gymId = await getDefaultGymId();
  const rows = await queryAll<PlanRow>(
    'SELECT * FROM plans WHERE gym_id = $1 ORDER BY days_per_week ASC',
    [gymId],
  );
  return rows.map(mapPlan);
}

export async function getPlanById(id: number): Promise<PlanRow | undefined> {
  const gymId = await getDefaultGymId();
  return queryOne<PlanRow>('SELECT * FROM plans WHERE gym_id = $1 AND id = $2', [gymId, id]);
}

export async function updatePlanPrice(id: number, priceCents: number): Promise<void> {
  const gymId = await getDefaultGymId();
  await execute('UPDATE plans SET price_cents = $1 WHERE gym_id = $2 AND id = $3', [
    priceCents,
    gymId,
    id,
  ]);
}
