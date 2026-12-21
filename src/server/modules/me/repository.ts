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

/** Actualiza el perfil de la cuenta (`users`) y, si tiene gimnasio, su ficha (`members`). */
export async function updateAccountProfile(params: {
  userId: number;
  memberId: number | null;
  gymId: number | null;
  firstName: string;
  lastName: string;
  dni: string;
  phone: string;
}): Promise<boolean> {
  return transaction(async () => {
    const user = await queryOne<{ id: number }>(
      `UPDATE users
       SET first_name = $1, last_name = $2, dni = $3, phone = $4, updated_at = now()
       WHERE id = $5
       RETURNING id`,
      [params.firstName, params.lastName, params.dni, params.phone, params.userId],
    );
    if (!user) return false;

    if (params.memberId !== null && params.gymId !== null) {
      await execute(
        `UPDATE members
         SET first_name = $1, last_name = $2, phone = $3, dni = $4, updated_at = now()
         WHERE id = $5 AND gym_id = $6`,
        [params.firstName, params.lastName, params.phone, params.dni, params.memberId, params.gymId],
      );
    }
    return true;
  });
}

export type PortalGymRow = {
  id: number;
  name: string;
  theme_accent: string;
  status: 'trial' | 'active' | 'suspended';
  monthly_price_cents: number;
  paid_until: string | Date | null;
  grace_days: number;
  member_portal_enabled: boolean;
  member_portal_password_hash: string;
};

/** Gimnasios con portal de socios habilitado y contraseña configurada. */
export function listPortalGyms(): Promise<PortalGymRow[]> {
  return queryAll<PortalGymRow>(
    `SELECT id, name, theme_accent, status, monthly_price_cents, paid_until, grace_days,
            member_portal_enabled, member_portal_password_hash
     FROM gyms
     WHERE member_portal_enabled = true
       AND btrim(member_portal_password_hash) <> ''
     ORDER BY lower(name), id`,
  );
}

export function findGymForJoin(id: number): Promise<PortalGymRow | undefined> {
  return queryOne<PortalGymRow>(
    `SELECT id, name, theme_accent, status, monthly_price_cents, paid_until, grace_days,
            member_portal_enabled, member_portal_password_hash
     FROM gyms
     WHERE id = $1`,
    [id],
  );
}

export type JoinGymRepoResult = {
  conflict: 'ambiguous' | 'taken' | 'already' | 'notfound' | null;
  memberId?: number;
  reactivated?: boolean;
};

/**
 * Vincula una cuenta sin gimnasio al gimnasio elegido. Si el gimnasio ya tenía
 * una ficha con el mismo email o DNI, la reactiva sin duplicarla; si no, la crea.
 * Usa el `gymId` destino explícito (el actor todavía no tiene tenant).
 */
export async function joinGymForUser(params: {
  userId: number;
  gymId: number;
  email: string;
  firstName: string;
  lastName: string;
  dni: string;
  phone: string;
}): Promise<JoinGymRepoResult> {
  return transaction(async () => {
    const user = await queryOne<{ id: number; gym_id: number | null }>(
      'SELECT id, gym_id FROM users WHERE id = $1 FOR UPDATE',
      [params.userId],
    );
    if (!user) return { conflict: 'notfound' };
    if (user.gym_id !== null) return { conflict: 'already' };

    const candidates = await queryAll<{ id: number }>(
      `SELECT id
       FROM members
       WHERE gym_id = $1
         AND (
           (email <> '' AND lower(email) = lower($2))
           OR ($3 <> '' AND lower(dni) = lower($3))
         )
       ORDER BY id
       LIMIT 2`,
      [params.gymId, params.email, params.dni],
    );
    if (candidates.length > 1) return { conflict: 'ambiguous' };

    let memberId: number;
    let reactivated = false;

    if (candidates.length === 1) {
      memberId = candidates[0]!.id;
      const taken = await queryOne<{ id: number }>(
        `SELECT id FROM users
         WHERE gym_id = $1 AND member_id = $2 AND role = 'member'
         LIMIT 1`,
        [params.gymId, memberId],
      );
      if (taken) return { conflict: 'taken' };

      // La ficha precargada por el gimnasio conserva sus datos; solo se reactiva.
      await execute(
        "UPDATE members SET status = 'active', updated_at = now() WHERE id = $1 AND gym_id = $2",
        [memberId, params.gymId],
      );
      reactivated = true;
    } else {
      const inserted = await queryOne<{ id: number }>(
        `INSERT INTO members (gym_id, first_name, last_name, email, dni, phone, status)
         VALUES ($1, $2, $3, $4, $5, $6, 'active')
         RETURNING id`,
        [
          params.gymId,
          params.firstName,
          params.lastName,
          params.email,
          params.dni,
          params.phone,
        ],
      );
      memberId = inserted!.id;
    }

    await execute(
      'UPDATE users SET gym_id = $1, member_id = $2, updated_at = now() WHERE id = $3',
      [params.gymId, memberId, params.userId],
    );

    return { conflict: null, memberId, reactivated };
  });
}

/**
 * Da de baja al socio si tiene una cuota no anulada vigente hoy o si todavía no
 * tiene rutinas ni cuotas registradas en el gimnasio (una unión accidental no
 * deja la cuenta atrapada). Archiva la ficha y desvincula la cuenta sin revocar
 * la sesión.
 */
export async function leaveGymForMember(params: {
  userId: number;
  memberId: number;
  gymId: number;
  today: string;
}): Promise<{ conflict: 'not_linked' | 'no_membership' | null }> {
  return transaction(async () => {
    const user = await queryOne<{ id: number; gym_id: number | null; member_id: number | null }>(
      'SELECT id, gym_id, member_id FROM users WHERE id = $1 FOR UPDATE',
      [params.userId],
    );
    if (
      !user ||
      user.gym_id !== params.gymId ||
      user.member_id !== params.memberId
    ) {
      return { conflict: 'not_linked' };
    }

    const membership = await queryOne<{ ok: number }>(
      `SELECT 1 AS ok
       FROM memberships
       WHERE gym_id = $1 AND member_id = $2
         AND status <> 'cancelled'
         AND starts_on <= $3 AND ends_on >= $3
       LIMIT 1`,
      [params.gymId, params.memberId, params.today],
    );
    if (!membership) {
      const registered = await queryOne<{ has_history: boolean }>(
        `SELECT (
           EXISTS (SELECT 1 FROM memberships WHERE gym_id = $1 AND member_id = $2)
           OR EXISTS (SELECT 1 FROM routines WHERE gym_id = $1 AND member_id = $2)
         ) AS has_history`,
        [params.gymId, params.memberId],
      );
      if (registered?.has_history) return { conflict: 'no_membership' };
    }

    await execute(
      "UPDATE members SET status = 'archived', updated_at = now() WHERE id = $1 AND gym_id = $2",
      [params.memberId, params.gymId],
    );
    await execute(
      'UPDATE users SET gym_id = NULL, member_id = NULL, updated_at = now() WHERE id = $1',
      [params.userId],
    );

    return { conflict: null };
  });
}

/**
 * Elimina la cuenta de autenticación si ya no tiene gimnasio. Las sesiones,
 * dispositivos y tokens caen por `ON DELETE CASCADE`; la ficha archivada del
 * socio y su historial quedan intactos.
 */
export async function deleteUnlinkedUser(userId: number): Promise<boolean> {
  return transaction(async () => {
    const row = await queryOne<{ id: number }>(
      `DELETE FROM users
       WHERE id = $1 AND gym_id IS NULL AND member_id IS NULL
       RETURNING id`,
      [userId],
    );
    return Boolean(row);
  });
}

export async function getGymPaymentInfoForMember(gymId: number): Promise<{ payment_alias: string; payment_cbu: string; payment_holder: string; payment_notes: string } | undefined> {
  return queryOne(
    'SELECT payment_alias, payment_cbu, payment_holder, payment_notes FROM gyms WHERE id = $1',
    [gymId],
  );
}
