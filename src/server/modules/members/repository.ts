import type { MemberInput, MemberUpdateInput } from '../../../shared/schemas';
import { HEALTH_CONSENT_VERSION, type MemberStatus } from '../../../shared/types';
import { execute, queryAll, queryOne, transaction } from '../../infra/db';
import { getDefaultGymId } from '../../infra/db/tenant';
import {
  mapMember,
  mapMemberListItem,
  mapMembershipRow,
  mapRoutineListItem,
  type HealthRow,
  type MemberListRow,
  type MemberRow,
  type MembershipRow,
  type RoutineRow,
} from '../../shared/mappers';

type MemberListFilters = {
  query: string;
  status?: MemberStatus;
  missingMembership?: boolean;
};

const MEMBER_MEMBERSHIP_JOIN = `LEFT JOIN memberships ms ON ms.id = (
  SELECT id FROM memberships
  WHERE member_id = m.id AND gym_id = m.gym_id AND status <> 'cancelled'
  ORDER BY ends_on DESC, id DESC
  LIMIT 1
)`;

function buildMemberFilters(
  gymId: number,
  filters: MemberListFilters,
  today?: string,
): { where: string; params: Array<string | number> } {
  const conditions = ['m.gym_id = $1'];
  const params: Array<string | number> = [gymId];
  let position = 2;

  if (filters.query.trim()) {
    const term = `%${filters.query.trim()}%`;
    conditions.push(
      `(m.first_name ILIKE $${position} OR m.last_name ILIKE $${position + 1} OR m.dni ILIKE $${position + 2} OR m.phone ILIKE $${position + 3})`,
    );
    params.push(term, term, term, term);
    position += 4;
  }

  if (filters.status) {
    conditions.push(`m.status = $${position}`);
    params.push(filters.status);
    position += 1;
  }

  if (filters.missingMembership) {
    conditions.push(`(ms.id IS NULL OR ms.ends_on < $${position})`);
    params.push(today ?? '');
  }

  return { where: conditions.join(' AND '), params };
}

export async function listMembers(query: string, status?: MemberStatus) {
  const gymId = await getDefaultGymId();
  const { where, params } = buildMemberFilters(gymId, { query, status });
  const rows = await queryAll<MemberListRow>(
    `SELECT m.*,
            p.name AS plan_name,
            ms.ends_on AS membership_ends_on
     FROM members m
     ${MEMBER_MEMBERSHIP_JOIN}
     LEFT JOIN plans p ON p.id = ms.plan_id AND p.gym_id = m.gym_id
     WHERE ${where}
     ORDER BY lower(m.last_name), lower(m.first_name)
     LIMIT 300`,
    params,
  );

  return rows.map(mapMemberListItem);
}

export async function listMembersPage(
  filters: MemberListFilters & { today?: string; limit: number; offset: number },
) {
  const gymId = await getDefaultGymId();
  const { where, params } = buildMemberFilters(gymId, filters, filters.today);

  const totalRow = await queryOne<{ total: number }>(
    `SELECT COUNT(*)::int AS total
     FROM members m
     ${MEMBER_MEMBERSHIP_JOIN}
     WHERE ${where}`,
    params,
  );

  const rows = await queryAll<MemberListRow>(
    `SELECT m.*,
            p.name AS plan_name,
            ms.ends_on AS membership_ends_on
     FROM members m
     ${MEMBER_MEMBERSHIP_JOIN}
     LEFT JOIN plans p ON p.id = ms.plan_id AND p.gym_id = m.gym_id
     WHERE ${where}
     ORDER BY lower(m.last_name), lower(m.first_name)
     LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, filters.limit, filters.offset],
  );

  return { items: rows.map(mapMemberListItem), total: totalRow?.total ?? 0 };
}

export async function getMemberRow(id: number): Promise<MemberRow | undefined> {
  const gymId = await getDefaultGymId();
  return queryOne<MemberRow>('SELECT * FROM members WHERE id = $1 AND gym_id = $2', [id, gymId]);
}

export async function getHealthRow(memberId: number): Promise<HealthRow | undefined> {
  const gymId = await getDefaultGymId();
  return queryOne<HealthRow>(
    `SELECT h.*
     FROM member_health h
     JOIN members m ON m.id = h.member_id
     WHERE h.member_id = $1 AND m.gym_id = $2`,
    [memberId, gymId],
  );
}

export async function getLatestMembershipRow(
  memberId: number,
): Promise<MembershipRow | undefined> {
  const gymId = await getDefaultGymId();
  return queryOne<MembershipRow>(
    `SELECT ms.*, p.name AS plan_name, p.days_per_week
     FROM memberships ms
     JOIN plans p ON p.id = ms.plan_id AND p.gym_id = ms.gym_id
     WHERE ms.member_id = $1 AND ms.gym_id = $2 AND ms.status <> 'cancelled'
     ORDER BY ms.ends_on DESC, ms.id DESC
     LIMIT 1`,
    [memberId, gymId],
  );
}

export async function getMemberships(memberId: number) {
  const gymId = await getDefaultGymId();
  const rows = await queryAll<MembershipRow>(
    `SELECT ms.*, p.name AS plan_name, p.days_per_week
     FROM memberships ms
     JOIN plans p ON p.id = ms.plan_id AND p.gym_id = ms.gym_id
     WHERE ms.member_id = $1 AND ms.gym_id = $2
     ORDER BY ms.ends_on DESC, ms.id DESC`,
    [memberId, gymId],
  );
  return rows.map(mapMembershipRow);
}

export async function getMembershipRow(
  memberId: number,
  membershipId: number,
): Promise<MembershipRow | undefined> {
  const gymId = await getDefaultGymId();
  return queryOne<MembershipRow>(
    `SELECT ms.*, p.name AS plan_name, p.days_per_week
     FROM memberships ms
     JOIN plans p ON p.id = ms.plan_id AND p.gym_id = ms.gym_id
     WHERE ms.id = $1 AND ms.member_id = $2 AND ms.gym_id = $3`,
    [membershipId, memberId, gymId],
  );
}

/** La cuota no se borra: se marca anulada con motivo y actor. */
export async function voidMembership(
  memberId: number,
  membershipId: number,
  reason: string,
  actorId: number,
): Promise<boolean> {
  const gymId = await getDefaultGymId();
  const row = await queryOne<{ id: number }>(
    `UPDATE memberships
     SET status = 'cancelled', cancelled_at = now(), cancelled_by = $4, cancel_reason = $5
     WHERE id = $1 AND member_id = $2 AND gym_id = $3 AND status <> 'cancelled'
     RETURNING id`,
    [membershipId, memberId, gymId, actorId, reason],
  );
  return Boolean(row);
}

/**
 * Fusiona `sourceId` dentro de `targetId` conservando cuotas, rutinas e
 * inscripciones. El socio origen queda archivado (no se borra).
 */
export async function mergeMembers(targetId: number, sourceId: number): Promise<void> {
  const gymId = await getDefaultGymId();

  await transaction(async () => {
    // Las versiones de rutina son únicas por socio: se corren para evitar choque.
    await execute(
      `UPDATE routines
       SET version = version + (
         SELECT COALESCE(MAX(version), 0) FROM routines
         WHERE member_id = $1 AND gym_id = $2
       )
       WHERE member_id = $3 AND gym_id = $2`,
      [targetId, gymId, sourceId],
    );
    await execute('UPDATE routines SET member_id = $1 WHERE member_id = $2 AND gym_id = $3', [
      targetId,
      sourceId,
      gymId,
    ]);
    await execute('UPDATE memberships SET member_id = $1 WHERE member_id = $2 AND gym_id = $3', [
      targetId,
      sourceId,
      gymId,
    ]);

    // Un socio no puede quedar inscripto dos veces al mismo evento.
    await execute(
      `DELETE FROM event_inscriptions source
       USING event_inscriptions target
       WHERE source.member_id = $1 AND target.member_id = $2
         AND source.event_id = target.event_id
         AND source.gym_id = $3 AND target.gym_id = $3`,
      [sourceId, targetId, gymId],
    );
    await execute(
      'UPDATE event_inscriptions SET member_id = $1 WHERE member_id = $2 AND gym_id = $3',
      [targetId, sourceId, gymId],
    );

    // Si el origen tenía cuenta y el destino no, la cuenta se mueve; si no, se deshabilita.
    const moved = await queryOne<{ id: number }>(
      `UPDATE users SET member_id = $1
       WHERE member_id = $2 AND gym_id = $3
         AND NOT EXISTS (
           SELECT 1 FROM users existing WHERE existing.member_id = $1 AND existing.gym_id = $3
         )
       RETURNING id`,
      [targetId, sourceId, gymId],
    );
    if (!moved) {
      await execute(
        `UPDATE users SET status = 'disabled' WHERE member_id = $1 AND gym_id = $2`,
        [sourceId, gymId],
      );
    }
    await execute(
      `UPDATE sessions SET revoked_at = now()
       WHERE revoked_at IS NULL
         AND user_id IN (
           SELECT id FROM users WHERE member_id = $1 AND gym_id = $2 AND status = 'disabled'
         )`,
      [sourceId, gymId],
    );

    await execute("UPDATE members SET status = 'archived' WHERE id = $1 AND gym_id = $2", [
      sourceId,
      gymId,
    ]);
  });
}

export async function getMemberDetails(id: number) {
  const row = await getMemberRow(id);
  if (!row) return null;
  const [health, membership] = await Promise.all([
    getHealthRow(id),
    getLatestMembershipRow(id),
  ]);
  return mapMember(row, health, membership);
}

export async function getMemberName(id: number): Promise<string | undefined> {
  const gymId = await getDefaultGymId();
  const row = await queryOne<{ first_name: string; last_name: string }>(
    'SELECT first_name, last_name FROM members WHERE id = $1 AND gym_id = $2',
    [id, gymId],
  );
  return row ? `${row.last_name}, ${row.first_name}` : undefined;
}

export async function createMember(input: MemberInput): Promise<number> {
  const gymId = await getDefaultGymId();

  return transaction(async () => {
    const memberId = await insertMember(gymId, input);
    await upsertHealth(memberId, input);
    return memberId;
  });
}

type ImportedMemberInput = Omit<MemberInput, 'health'>;

export async function createImportedMember(
  input: ImportedMemberInput,
  membership: {
    planId: number;
    priceCents: number;
    startsOn: string;
    endsOn: string;
    notes?: string;
  } | null,
): Promise<number> {
  const gymId = await getDefaultGymId();

  return transaction(async () => {
    const memberId = await insertMember(gymId, input);
    if (membership) {
      await execute(
        `INSERT INTO memberships (gym_id, member_id, plan_id, price_cents, starts_on, ends_on, status, notes)
         VALUES ($1, $2, $3, $4, $5, $6, 'active', $7)`,
        [
          gymId,
          memberId,
          membership.planId,
          membership.priceCents,
          membership.startsOn,
          membership.endsOn,
          membership.notes ?? '',
        ],
      );
    }
    return memberId;
  });
}

async function insertMember(
  gymId: number,
  input: Omit<MemberInput, 'health'>,
): Promise<number> {
  const row = await queryOne<{ id: number }>(
    `INSERT INTO members (
      gym_id, first_name, last_name, dni, birth_date, phone, email, address,
      emergency_name, emergency_phone, notes, status
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
    RETURNING id`,
    [
      gymId,
      input.firstName,
      input.lastName,
      input.dni || '',
      input.birthDate,
      input.phone || '',
      input.email || '',
      input.address || '',
      input.emergencyName || '',
      input.emergencyPhone || '',
      input.notes || '',
      input.status,
    ],
  );

  return row!.id;
}

export async function updateMember(id: number, input: MemberUpdateInput): Promise<void> {
  const gymId = await getDefaultGymId();

  await transaction(async () => {
    const sets: string[] = [];
    const params: Array<string | number | null> = [];
    let position = 1;

    const map: Array<[keyof MemberUpdateInput, string]> = [
      ['firstName', 'first_name'],
      ['lastName', 'last_name'],
      ['dni', 'dni'],
      ['birthDate', 'birth_date'],
      ['phone', 'phone'],
      ['email', 'email'],
      ['address', 'address'],
      ['emergencyName', 'emergency_name'],
      ['emergencyPhone', 'emergency_phone'],
      ['notes', 'notes'],
      ['status', 'status'],
    ];
    const allowed = new Set(map.map(([, column]) => column));

    for (const [key, column] of map) {
      if (!allowed.has(column)) continue;
      const value = input[key] as string | number | null | undefined;
      if (value === undefined) continue;
      sets.push(`${column} = $${position}`);
      // `birth_date` es la única columna de texto/fecha nullable del formulario.
      params.push(column === 'birth_date' && value === '' ? null : value);
      position += 1;
    }

    if (sets.length) {
      params.push(id, gymId);
      await execute(
        `UPDATE members SET ${sets.join(', ')} WHERE id = $${position} AND gym_id = $${position + 1}`,
        params,
      );
    }

    if (input.health !== undefined) {
      await upsertHealth(id, input as MemberInput);
    }
  });
}

async function upsertHealth(
  memberId: number,
  input: MemberInput | MemberUpdateInput,
): Promise<void> {
  const health = input.health;
  if (!health) return;

  const existing = await getHealthRow(memberId);
  const keepsConsent = Boolean(
    health.consentSigned && existing?.consent_version === HEALTH_CONSENT_VERSION,
  );
  const consentSignedAt = health.consentSigned
    ? (keepsConsent ? existing!.consent_signed_at : new Date())
    : null;
  const consentVersion = health.consentSigned ? HEALTH_CONSENT_VERSION : null;

  await execute(
    `INSERT INTO member_health (
      member_id, conditions, injuries, medications, medical_clearance,
      medical_clearance_expires_on, consent_signed_at, consent_version, notes
    ) VALUES ($1, $2::jsonb, $3, $4, $5, $6, $7, $8, $9)
    ON CONFLICT (member_id) DO UPDATE SET
      conditions = excluded.conditions,
      injuries = excluded.injuries,
      medications = excluded.medications,
      medical_clearance = excluded.medical_clearance,
      medical_clearance_expires_on = excluded.medical_clearance_expires_on,
      consent_signed_at = excluded.consent_signed_at,
      consent_version = excluded.consent_version,
      notes = excluded.notes,
      updated_at = now()`,
    [
      memberId,
      JSON.stringify(health.conditions ?? []),
      health.injuries ?? '',
      health.medications ?? '',
      health.medicalClearance,
      health.medicalClearanceExpiresOn ?? null,
      consentSignedAt,
      consentVersion,
      health.notes ?? '',
    ],
  );
}

/** Borra solo los datos de salud; cuotas y rutinas quedan intactas. */
export async function deleteHealth(memberId: number): Promise<void> {
  const gymId = await getDefaultGymId();
  await execute(
    `DELETE FROM member_health
     WHERE member_id = $1
       AND EXISTS (SELECT 1 FROM members WHERE id = $1 AND gym_id = $2)`,
    [memberId, gymId],
  );
}

export async function archiveMember(id: number): Promise<void> {
  const gymId = await getDefaultGymId();
  await execute("UPDATE members SET status = 'archived' WHERE id = $1 AND gym_id = $2", [
    id,
    gymId,
  ]);
}

export async function listRoutinesForMember(memberId: number) {
  const gymId = await getDefaultGymId();
  const rows = await queryAll<RoutineRow>(
    `SELECT * FROM routines
     WHERE member_id = $1 AND gym_id = $2
     ORDER BY version DESC, id DESC`,
    [memberId, gymId],
  );
  return rows.map(mapRoutineListItem);
}

export async function createMembership(
  memberId: number,
  planId: number,
  priceCents: number,
  startsOn: string,
  endsOn: string,
  notes: string,
): Promise<number> {
  const gymId = await getDefaultGymId();

  return transaction(async () => {
    await execute(
      `UPDATE memberships
       SET status = 'expired'
       WHERE member_id = $1 AND gym_id = $2 AND status = 'active'`,
      [memberId, gymId],
    );

    const row = await queryOne<{ id: number }>(
      `INSERT INTO memberships (gym_id, member_id, plan_id, price_cents, starts_on, ends_on, status, notes)
       VALUES ($1, $2, $3, $4, $5, $6, 'active', $7)
       RETURNING id`,
      [gymId, memberId, planId, priceCents, startsOn, endsOn, notes],
    );

    return row!.id;
  });
}
