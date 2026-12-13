import type {
  Condition,
  Event,
  EventInscription,
  EventStatus,
  Member,
  MemberHealth,
  MemberListItem,
  MemberStatus,
  Membership,
  Plan,
  Routine,
  RoutineInput,
  RoutineListItem,
  RoutinePlan,
  RoutineSource,
  RoutineStatus,
  WorkoutLog,
} from '../../shared/types';
import { toIso } from './dates';

export type MemberRow = {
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
  notes: string | null;
  status: MemberStatus;
  created_at: string | Date;
  updated_at: string | Date;
};

export type HealthRow = {
  member_id: number;
  conditions: unknown;
  injuries: string;
  medications: string;
  medical_clearance: boolean;
  medical_clearance_expires_on: string | null;
  consent_signed_at: string | Date | null;
  consent_version: string | null;
  notes: string;
  updated_at: string | Date;
};

export type PlanRow = {
  id: number;
  name: string;
  days_per_week: number;
  price_cents: number;
  active: boolean;
  created_at: string | Date;
  updated_at: string | Date;
};

export type MembershipRow = {
  id: number;
  member_id: number;
  plan_id: number;
  price_cents: number;
  starts_on: string;
  ends_on: string;
  status: 'active' | 'expired' | 'cancelled';
  notes: string | null;
  cancelled_at: string | Date | null;
  cancel_reason: string | null;
  created_at: string | Date;
  plan_name?: string;
  days_per_week?: number;
};

export type MemberListRow = MemberRow & {
  plan_name: string | null;
  membership_ends_on: string | null;
};

export type EventRow = {
  id: number;
  title: string;
  description: string;
  event_at: string | Date;
  registration_closes_at: string | Date;
  cancellation_deadline: string | Date;
  status: EventStatus;
  max_attendees: number | null;
  inscription_count: number;
  created_at: string | Date;
  updated_at: string | Date;
};

export type EventInscriptionRow = {
  id: number;
  event_id: number;
  member_id: number;
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  cancelled_at: string | Date | null;
  created_at: string | Date;
};

export type WorkoutLogRow = {
  id: number;
  routine_id: number;
  routine_version: number;
  performed_on: string;
  day_index: number;
  completed: boolean;
  duration_minutes: number | null;
  notes: string;
  created_at: string | Date;
};

export type RoutineRow = {
  id: number;
  member_id: number;
  version: number;
  status: RoutineStatus;
  source: RoutineSource;
  rules_version: string;
  input: unknown;
  plan: unknown;
  warnings: unknown;
  seed: number;
  created_at: string | Date;
  updated_at: string | Date;
  member_name?: string;
};

function parseJson<T>(value: unknown, fallback: T): T {
  if (value === null || value === undefined) return fallback;
  if (typeof value !== 'string') return value as T;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export function parseJsonArray<T = string>(value: unknown): T[] {
  const parsed = parseJson<unknown>(value, []);
  return Array.isArray(parsed) ? (parsed as T[]) : [];
}

export function mapHealthRow(row: HealthRow | undefined): MemberHealth | null {
  if (!row) return null;
  return {
    conditions: parseJsonArray<Condition>(row.conditions),
    injuries: row.injuries,
    medications: row.medications,
    medicalClearance: Boolean(row.medical_clearance),
    medicalClearanceExpiresOn: row.medical_clearance_expires_on,
    consentSignedAt: row.consent_signed_at ? toIso(row.consent_signed_at) : null,
    consentVersion: row.consent_version,
    notes: row.notes,
    updatedAt: toIso(row.updated_at),
  };
}

export function mapMembershipRow(row: MembershipRow | undefined): Membership | null {
  if (!row) return null;
  return {
    id: row.id,
    memberId: row.member_id,
    planId: row.plan_id,
    planName: row.plan_name ?? '',
    daysPerWeek: row.days_per_week ?? 0,
    priceCents: row.price_cents,
    startsOn: row.starts_on,
    endsOn: row.ends_on,
    status: row.status,
    notes: row.notes,
    cancelledAt: row.cancelled_at ? toIso(row.cancelled_at) : null,
    cancelReason: row.cancel_reason || null,
    createdAt: toIso(row.created_at),
  };
}

export function mapMember(
  row: MemberRow,
  health: HealthRow | undefined,
  membership: MembershipRow | undefined,
): Member {
  return {
    id: row.id,
    firstName: row.first_name,
    lastName: row.last_name,
    dni: row.dni,
    birthDate: row.birth_date,
    phone: row.phone,
    email: row.email,
    address: row.address,
    emergencyName: row.emergency_name,
    emergencyPhone: row.emergency_phone,
    notes: row.notes,
    status: row.status,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
    health: mapHealthRow(health),
    currentMembership: mapMembershipRow(membership),
  };
}

export function mapMemberListItem(row: MemberListRow): MemberListItem {
  return {
    id: row.id,
    firstName: row.first_name,
    lastName: row.last_name,
    dni: row.dni,
    email: row.email,
    phone: row.phone,
    status: row.status,
    planName: row.plan_name,
    membershipEndsOn: row.membership_ends_on,
    createdAt: toIso(row.created_at),
  };
}

export function mapPlan(row: PlanRow): Plan {
  return {
    id: row.id,
    name: row.name,
    daysPerWeek: row.days_per_week,
    priceCents: row.price_cents,
    active: Boolean(row.active),
    updatedAt: toIso(row.updated_at),
  };
}

export function mapRoutine(row: RoutineRow): Routine {
  return {
    id: row.id,
    memberId: row.member_id,
    memberName: row.member_name,
    version: row.version,
    status: row.status,
    source: row.source,
    rulesVersion: row.rules_version,
    input: parseJson<RoutineInput>(row.input, {} as RoutineInput),
    plan: parseJson<RoutinePlan>(row.plan, {} as RoutinePlan),
    warnings: parseJsonArray(row.warnings),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

export function mapRoutineListItem(row: RoutineRow): RoutineListItem {
  const plan = parseJson<RoutinePlan>(row.plan, {} as RoutinePlan);
  return {
    id: row.id,
    version: row.version,
    status: row.status,
    source: row.source,
    goalLabel: plan.summary.goalLabel,
    daysPerWeek: plan.summary.daysPerWeek,
    createdAt: toIso(row.created_at),
  };
}

export function mapEvent(row: EventRow): Event {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    eventAt: toIso(row.event_at),
    registrationClosesAt: toIso(row.registration_closes_at),
    cancellationDeadline: toIso(row.cancellation_deadline),
    status: row.status,
    maxAttendees: row.max_attendees,
    inscriptionCount: row.inscription_count,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

export function mapEventInscription(row: EventInscriptionRow): EventInscription {
  return {
    id: row.id,
    eventId: row.event_id,
    memberId: row.member_id,
    firstName: row.first_name,
    lastName: row.last_name,
    email: row.email,
    phone: row.phone,
    cancelledAt: row.cancelled_at ? toIso(row.cancelled_at) : null,
    createdAt: toIso(row.created_at),
  };
}

export function mapWorkoutLog(row: WorkoutLogRow): WorkoutLog {
  return {
    id: row.id,
    routineId: row.routine_id,
    routineVersion: row.routine_version,
    performedOn: row.performed_on,
    dayIndex: row.day_index,
    completed: Boolean(row.completed),
    durationMinutes: row.duration_minutes,
    notes: row.notes,
    createdAt: toIso(row.created_at),
  };
}
