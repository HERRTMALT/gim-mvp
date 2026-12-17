import type { WorkoutLog } from '../../../shared/types';
import { execute, queryAll, queryOne, transaction } from '../../infra/db';
import { getDefaultGymId } from '../../infra/db/tenant';
import { mapWorkoutLog, type WorkoutLogRow } from '../../shared/mappers';

export async function upsertWorkoutLog(params: {
  memberId: number;
  routineId: number;
  routineVersion: number;
  performedOn: string;
  dayIndex: number;
  durationMinutes: number | null;
  notes: string;
}): Promise<WorkoutLog> {
  const gymId = await getDefaultGymId();
  const row = await queryOne<WorkoutLogRow>(
    `INSERT INTO workout_logs (
       gym_id, member_id, routine_id, routine_version,
       performed_on, day_index, completed, duration_minutes, notes
     ) VALUES ($1, $2, $3, $4, $5, $6, true, $7, $8)
     ON CONFLICT (member_id, routine_id, routine_version, performed_on, day_index)
     DO UPDATE SET
       completed = true,
       duration_minutes = excluded.duration_minutes,
       notes = excluded.notes
     RETURNING *`,
    [
      gymId,
      params.memberId,
      params.routineId,
      params.routineVersion,
      params.performedOn,
      params.dayIndex,
      params.durationMinutes,
      params.notes,
    ],
  );
  return mapWorkoutLog(row!);
}

export async function listWorkoutLogs(
  memberId: number,
  from: string,
  to: string,
): Promise<WorkoutLog[]> {
  const gymId = await getDefaultGymId();
  const rows = await queryAll<WorkoutLogRow>(
    `SELECT *
     FROM workout_logs
     WHERE gym_id = $1 AND member_id = $2 AND performed_on BETWEEN $3 AND $4
     ORDER BY performed_on DESC, day_index`,
    [gymId, memberId, from, to],
  );
  return rows.map(mapWorkoutLog);
}

export async function deleteWorkoutLog(memberId: number, id: number): Promise<boolean> {
  const gymId = await getDefaultGymId();
  const row = await queryOne<{ id: number }>(
    `DELETE FROM workout_logs
     WHERE id = $1 AND gym_id = $2 AND member_id = $3
     RETURNING id`,
    [id, gymId, memberId],
  );
  return Boolean(row);
}


export function updateMemberProfile(
  memberId: number,
  gymId: number,
  input: { firstName: string; lastName: string; phone: string; dni: string },
) {
  return queryOne<{ id: number }>(
    `UPDATE members
     SET first_name = $1, last_name = $2, phone = $3, dni = $4, updated_at = now()
     WHERE id = $5 AND gym_id = $6
     RETURNING id`,
    [input.firstName, input.lastName, input.phone || null, input.dni || null, memberId, gymId],
  );
}

export type GymPortalBySlugRow = {
  id: number;
  name: string;
  status: string;
  member_portal_enabled: boolean;
  member_portal_password_hash: string;
};

export function findGymBySlug(slug: string) {
  return queryOne<GymPortalBySlugRow>(
    `SELECT id, name, status, member_portal_enabled, member_portal_password_hash
     FROM gyms WHERE lower(slug) = lower($1)`,
    [slug],
  );
}

type SwitchResult = { conflict: 'taken' | 'notfound' | null; memberId?: number };

export async function switchMemberGym(input: {
  userId: number;
  fromGymId: number;
  toGymId: number;
  email: string;
  firstName: string;
  lastName: string;
  dni: string;
  phone: string;
}): Promise<SwitchResult> {
  return transaction(async () => {
    let member = await queryOne<{ id: number }>(
      `SELECT id FROM members WHERE gym_id = $1 AND dni IS NOT NULL AND lower(dni) = lower($2) LIMIT 1`,
      [input.toGymId, input.dni],
    );

    if (!member) {
      member = await queryOne<{ id: number }>(
        `INSERT INTO members (gym_id, first_name, last_name, email, dni, phone)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id`,
        [input.toGymId, input.firstName, input.lastName, input.email, input.dni, input.phone || null],
      );
    } else {
      const taken = await queryOne<{ id: number }>(
        `SELECT id FROM users WHERE gym_id = $1 AND member_id = $2 AND role = 'member' AND id <> $3`,
        [input.toGymId, member.id, input.userId],
      );
      if (taken) return { conflict: 'taken' };
      await execute(
        `UPDATE members SET first_name = $1, last_name = $2, phone = $3, email = $4, dni = $5, updated_at = now()
         WHERE id = $6 AND gym_id = $7`,
        [input.firstName, input.lastName, input.phone || null, input.email, input.dni, member.id, input.toGymId],
      );
    }

    if (!member) return { conflict: 'notfound' };
    await execute(`UPDATE users SET gym_id = $1, member_id = $2 WHERE id = $3`, [input.toGymId, member.id, input.userId]);
    await execute(`UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL`, [input.userId]);
    return { conflict: null, memberId: member.id };
  });
}

export async function getGymPaymentInfoForMember(gymId: number): Promise<{ payment_alias: string; payment_cbu: string; payment_holder: string; payment_notes: string } | undefined> {
  return queryOne(
    'SELECT payment_alias, payment_cbu, payment_holder, payment_notes FROM gyms WHERE id = $1',
    [gymId],
  );
}
