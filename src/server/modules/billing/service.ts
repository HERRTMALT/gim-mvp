import { queryAll, execute } from '../../infra/db';
import { sendGymBillingEmail } from '../../infra/email';
import { recordAudit } from '../audit/repository';

type BillingGymRow = {
  id: number;
  name: string;
  status: 'trial' | 'active' | 'suspended';
  monthly_price_cents: number;
  paid_until: string | null;
  grace_days: number;
  contact_email: string;
};

function iso(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function addDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return iso(d);
}

export type BillingState = 'none' | 'ok' | 'due_soon' | 'grace' | 'over_grace';

/** Estado de cobro puro (fechas ISO YYYY-MM-DD). */
export function billingState(
  paidUntil: string | null,
  graceDays: number,
  monthlyPriceCents: number,
  today: string,
): BillingState {
  if (!paidUntil || monthlyPriceCents <= 0) return 'none';
  const graceEnd = addDays(paidUntil, graceDays);
  if (today > graceEnd) return 'over_grace';
  if (today > paidUntil) return 'grace';
  const dueIn = Math.round(
    (new Date(`${paidUntil}T00:00:00Z`).getTime() - new Date(`${today}T00:00:00Z`).getTime()) / 86400000,
  );
  if (dueIn <= 3) return 'due_soon';
  return 'ok';
}

async function alreadyAudited(gymId: number, action: string, refDate: string): Promise<boolean> {
  const rows = await queryAll<{ id: number }>(
    `SELECT id FROM audit_logs
     WHERE gym_id = $1 AND action = $2
       AND metadata->>'refDate' = $3
       AND created_at::date = current_date
     LIMIT 1`,
    [gymId, action, refDate],
  );
  return rows.length > 0;
}

export type BillingRunResult = {
  dueSoon: number;
  suspended: number;
  emailsSent: number;
  emailsFailed: number;
};

/**
 * Recordatorio de vencimiento y suspensión automática por falta de pago.
 * Idempotente por día+gym (auditoría refDate). Sin proveedor de email: igual
 * suspende y audita; el email queda como failed/not_configured.
 */
export async function runGymBilling(): Promise<BillingRunResult> {
  const gyms = await queryAll<BillingGymRow>(
    `SELECT id, name, status, monthly_price_cents, paid_until, grace_days, contact_email
     FROM gyms WHERE status IN ('trial','active')`,
  );
  const today = iso(new Date());
  let dueSoon = 0;
  let suspended = 0;
  let emailsSent = 0;
  let emailsFailed = 0;

  for (const gym of gyms) {
    if (!gym.paid_until || gym.monthly_price_cents <= 0) continue;
    const graceEnd = addDays(gym.paid_until, gym.grace_days);

    // Vencido + gracia agotada -> suspender.
    if (today > graceEnd) {
      if (!(await alreadyAudited(gym.id, 'gym.billing_suspended', gym.paid_until))) {
        await execute(`UPDATE gyms SET status = 'suspended' WHERE id = $1 AND status <> 'suspended'`, [gym.id]);
        // cortar sesiones de usuarios del gym
        await execute(
          `UPDATE sessions SET revoked_at = now()
           WHERE revoked_at IS NULL AND user_id IN (SELECT id FROM users WHERE gym_id = $1)`,
          [gym.id],
        );
        await recordAudit({
          actorId: null,
          gymId: gym.id,
          action: 'gym.billing_suspended',
          entityType: 'gym',
          entityId: gym.id,
          metadata: { paidUntil: gym.paid_until, graceDays: gym.grace_days, refDate: gym.paid_until },
        });
        suspended += 1;
        if (gym.contact_email) {
          const r = await sendGymBillingEmail(gym.contact_email, gym.name, 'suspended', gym.paid_until, gym.grace_days);
          if (r.ok) emailsSent += 1; else emailsFailed += 1;
        }
      }
      continue;
    }

    // Vence en <= 3 días (y todavía no venció) -> aviso.
    const dueIn = Math.round((new Date(`${gym.paid_until}T00:00:00Z`).getTime() - new Date(`${today}T00:00:00Z`).getTime()) / 86400000);
    if (dueIn >= 0 && dueIn <= 3) {
      if (await alreadyAudited(gym.id, 'gym.billing_due_soon', gym.paid_until)) continue;
      dueSoon += 1;
      let notified = false;
      if (gym.contact_email) {
        const r = await sendGymBillingEmail(gym.contact_email, gym.name, 'due_soon', gym.paid_until, gym.grace_days);
        if (r.ok) { emailsSent += 1; notified = true; } else emailsFailed += 1;
      }
      await recordAudit({
        actorId: null,
        gymId: gym.id,
        action: 'gym.billing_due_soon',
        entityType: 'gym',
        entityId: gym.id,
        metadata: { paidUntil: gym.paid_until, dueInDays: dueIn, notified, refDate: gym.paid_until },
      });
    }
  }

  return { dueSoon, suspended, emailsSent, emailsFailed };
}
