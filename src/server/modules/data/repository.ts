import { queryAll } from '../../infra/db';
import { getDefaultGymId } from '../../infra/db/tenant';

export type ExportMemberRow = {
  id: number;
  first_name: string;
  last_name: string;
  dni: string | null;
  birth_date: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  emergency_name: string | null;
  emergency_phone: string | null;
  status: string;
  notes: string | null;
  created_at: string | Date;
};

export type ExportMembershipRow = {
  id: number;
  member_id: number;
  first_name: string;
  last_name: string;
  dni: string | null;
  plan_name: string;
  days_per_week: number;
  price_cents: number;
  starts_on: string;
  ends_on: string;
  status: string;
  notes: string | null;
  created_at: string | Date;
};

export type ExportRoutineRow = {
  id: number;
  member_id: number;
  first_name: string;
  last_name: string;
  dni: string | null;
  version: number;
  status: string;
  source: string;
  rules_version: string;
  created_at: string | Date;
  plan: unknown;
};

export type ExportEventRow = {
  id: number;
  title: string;
  description: string;
  event_at: string | Date;
  registration_closes_at: string | Date;
  cancellation_deadline: string | Date;
  status: string;
  max_attendees: number | null;
  inscription_count: number;
  created_at: string | Date;
};

export type ImportPlanRow = {
  id: number;
  name: string;
  days_per_week: number;
  price_cents: number;
};

export async function listMembersForExport(): Promise<ExportMemberRow[]> {
  const gymId = await getDefaultGymId();
  return queryAll<ExportMemberRow>(
    `SELECT id, first_name, last_name, dni, birth_date, phone, email, address,
            emergency_name, emergency_phone, status, notes, created_at
     FROM members
     WHERE gym_id = $1
     ORDER BY lower(last_name), lower(first_name), id`,
    [gymId],
  );
}

export async function listMembershipsForExport(): Promise<ExportMembershipRow[]> {
  const gymId = await getDefaultGymId();
  return queryAll<ExportMembershipRow>(
    `SELECT ms.id, ms.member_id, m.first_name, m.last_name, m.dni,
            p.name AS plan_name, p.days_per_week, ms.price_cents,
            ms.starts_on, ms.ends_on, ms.status, ms.notes, ms.created_at
     FROM memberships ms
     JOIN members m ON m.id = ms.member_id AND m.gym_id = ms.gym_id
     JOIN plans p ON p.id = ms.plan_id AND p.gym_id = ms.gym_id
     WHERE ms.gym_id = $1
     ORDER BY lower(m.last_name), lower(m.first_name), ms.ends_on DESC, ms.id DESC`,
    [gymId],
  );
}

export async function listRoutinesForExport(): Promise<ExportRoutineRow[]> {
  const gymId = await getDefaultGymId();
  return queryAll<ExportRoutineRow>(
    `SELECT r.id, r.member_id, m.first_name, m.last_name, m.dni,
            r.version, r.status, r.source, r.rules_version, r.created_at, r.plan
     FROM routines r
     JOIN members m ON m.id = r.member_id AND m.gym_id = r.gym_id
     WHERE r.gym_id = $1
     ORDER BY lower(m.last_name), lower(m.first_name), r.version DESC, r.id DESC`,
    [gymId],
  );
}

export async function listEventsForExport(): Promise<ExportEventRow[]> {
  const gymId = await getDefaultGymId();
  return queryAll<ExportEventRow>(
    `SELECT e.id, e.title, e.description, e.event_at, e.registration_closes_at,
            e.cancellation_deadline, e.status, e.max_attendees,
            count(ei.id) FILTER (WHERE ei.cancelled_at IS NULL)::int AS inscription_count,
            e.created_at
     FROM events e
     LEFT JOIN event_inscriptions ei ON ei.event_id = e.id AND ei.gym_id = e.gym_id
     WHERE e.gym_id = $1
     GROUP BY e.id
     ORDER BY e.event_at DESC`,
    [gymId],
  );
}

export async function listActivePlans(): Promise<ImportPlanRow[]> {
  const gymId = await getDefaultGymId();
  return queryAll<ImportPlanRow>(
    `SELECT id, name, days_per_week, price_cents
     FROM plans
     WHERE gym_id = $1 AND active = true
     ORDER BY days_per_week`,
    [gymId],
  );
}

export async function listExistingMemberKeys(): Promise<
  Array<{ dni: string | null; email: string | null }>
> {
  const gymId = await getDefaultGymId();
  return queryAll<{ dni: string | null; email: string | null }>(
    'SELECT dni, email FROM members WHERE gym_id = $1',
    [gymId],
  );
}
