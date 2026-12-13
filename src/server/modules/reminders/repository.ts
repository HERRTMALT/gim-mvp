import { queryAll } from '../../infra/db';
import { getDefaultGymId } from '../../infra/db/tenant';

export type ReminderCandidateRow = {
  membership_id: number;
  member_id: number;
  gym_id: number;
  gym_name: string;
  first_name: string;
  last_name: string;
  email: string;
  plan_name: string;
  ends_on: string;
};

/**
 * Cuotas que vencen dentro de los próximos N días del gimnasio y que todavía
 * no recibieron recordatorio hoy. La fecha `ends_on` es un date puro; se
 * compara contra la fecha del gimnasio, no contra la hora del servidor.
 */
export async function findReminderCandidates(
  daysBefore: number,
): Promise<ReminderCandidateRow[]> {
  const gymId = await getDefaultGymId();
  return queryAll<ReminderCandidateRow>(
    `SELECT ms.id AS membership_id,
            m.id AS member_id,
            ms.gym_id,
            (SELECT name FROM gyms WHERE id = ms.gym_id) AS gym_name,
            m.first_name,
            m.last_name,
            m.email,
            p.name AS plan_name,
            ms.ends_on::text AS ends_on
     FROM memberships ms
     JOIN members m ON m.id = ms.member_id AND m.gym_id = ms.gym_id
     JOIN plans p ON p.id = ms.plan_id AND p.gym_id = ms.gym_id
     WHERE ms.gym_id = $1
       AND ms.status = 'active'
       AND m.status <> 'archived'
       AND coalesce(m.email, '') <> ''
       AND ms.ends_on = current_date + $2::int
       AND NOT EXISTS (
         SELECT 1 FROM audit_logs a
         WHERE a.gym_id = ms.gym_id
           AND a.action = 'membership.reminder_sent'
           AND a.entity_type = 'membership'
           AND a.entity_id = ms.id
           AND a.created_at::date = current_date
       )
     ORDER BY ms.ends_on, m.last_name`,
    [gymId, daysBefore],
  );
}
