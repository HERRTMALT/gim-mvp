import { sendMembershipReminderEmail } from '../../infra/email';
import { recordAudit } from '../audit/repository';
import { getReminderSettings } from '../gym/service';
import { findReminderCandidates } from './repository';

export type ReminderRunResult = {
  enabled: boolean;
  daysBefore: number;
  candidates: number;
  sent: number;
  failed: number;
  skipped: number;
};

/**
 * Envía los recordatorios del día. Solo registra la auditoría cuando el envío
 * se concretó, así un proveedor sin configurar no bloquea el recordatorio para
 * el próximo intento del mismo día.
 */
export async function runMembershipReminders(): Promise<ReminderRunResult> {
  const settings = await getReminderSettings();
  if (!settings.enabled) {
    return {
      enabled: false,
      daysBefore: settings.daysBefore,
      candidates: 0,
      sent: 0,
      failed: 0,
      skipped: 0,
    };
  }

  const candidates = await findReminderCandidates(settings.daysBefore);
  let sent = 0;
  let failed = 0;
  let skipped = 0;

  for (const candidate of candidates) {
    const result = await sendMembershipReminderEmail(
      candidate.email,
      candidate.gym_name,
      `${candidate.first_name} ${candidate.last_name}`.trim(),
      candidate.plan_name,
      candidate.ends_on,
    );

    if (!result.ok) {
      if (result.reason === 'not_configured') skipped += 1;
      else failed += 1;
      continue;
    }

    sent += 1;
    await recordAudit({
      actorId: null,
      gymId: candidate.gym_id,
      action: 'membership.reminder_sent',
      entityType: 'membership',
      entityId: candidate.membership_id,
      metadata: { memberId: candidate.member_id, endsOn: candidate.ends_on },
    });
  }

  return {
    enabled: true,
    daysBefore: settings.daysBefore,
    candidates: candidates.length,
    sent,
    failed,
    skipped,
  };
}
