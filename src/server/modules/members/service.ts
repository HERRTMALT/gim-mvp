import type { MemberInput, MemberUpdateInput, MembershipInput, MembershipVoidInput } from '../../../shared/schemas';
import type { AuthUser, MemberListItem } from '../../../shared/types';
import { plusDays, today as todayISO } from '../../shared/dates';
import { ConflictError, NotFoundError, ValidationError } from '../../shared/errors';
import { getPlanById, listPlans as listPlansRows } from '../plans/repository';
import { recordAudit } from '../audit/repository';
import {
  archiveMember,
  createMember,
  createMembership,
  deleteHealth,
  getHealthRow,
  getLatestMembershipRow,
  getMemberDetails,
  getMemberRow,
  getMembershipRow,
  getMemberships,
  listMembers,
  listMembersPage,
  listRoutinesForMember,
  mergeMembers,
  updateMember,
  voidMembership,
} from './repository';
import { mapHealthRow, mapMember } from '../../shared/mappers';

export async function searchMembers(input: {
  q: string;
  status?: Parameters<typeof listMembers>[1];
  membership?: 'missing';
  limit: number;
  offset: number;
}) {
  return listMembersPage({
    query: input.q,
    status: input.status,
    missingMembership: input.membership === 'missing',
    today: todayISO(),
    limit: input.limit,
    offset: input.offset,
  });
}

function normalizeKey(value: string | null | undefined): string {
  return (value ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

async function findMembersByKeys(
  keys: { dni?: string | null; email?: string | null },
  excludeId?: number,
): Promise<MemberListItem[]> {
  const dniKey = normalizeKey(keys.dni);
  const emailKey = normalizeKey(keys.email);
  if (!dniKey && !emailKey) return [];

  const members = await listMembers('');
  return members.filter(
    (member) =>
      member.id !== excludeId &&
      member.status !== 'archived' &&
      ((dniKey !== '' && normalizeKey(member.dni) === dniKey) ||
        (emailKey !== '' && normalizeKey(member.email) === emailKey)),
  );
}

/** Socios activos con el mismo DNI o email normalizado. */
export async function findMemberDuplicates(id: number): Promise<MemberListItem[]> {
  const row = await getMemberRow(id);
  if (!row) throw new NotFoundError('Socio no encontrado');
  return findMembersByKeys({ dni: row.dni, email: row.email }, id);
}

export async function getMember(id: number) {
  const row = await getMemberRow(id);
  if (!row) throw new NotFoundError('Socio no encontrado');
  const [health, membership] = await Promise.all([
    getHealthRow(id),
    getLatestMembershipRow(id),
  ]);
  return mapMember(row, health, membership);
}

export async function getMemberWithHistory(id: number) {
  const member = await getMemberDetails(id);
  if (!member) throw new NotFoundError('Socio no encontrado');
  const [memberships, routines] = await Promise.all([
    getMemberships(id),
    listRoutinesForMember(id),
  ]);
  return {
    member,
    memberships,
    routines,
  };
}

export async function addMember(input: MemberInput) {
  const duplicates = await findMembersByKeys({ dni: input.dni, email: input.email });
  if (duplicates.length > 0) {
    const duplicate = duplicates[0]!;
    throw new ConflictError(
      `Ya existe un socio con esos datos: ${duplicate.firstName} ${duplicate.lastName}. Revisá si es un duplicado y usá la fusión.`,
    );
  }
  const id = await createMember(input);
  return getMemberWithHistory(id);
}

export async function mergeMember(targetId: number, sourceId: number, actor: AuthUser) {
  if (targetId === sourceId) throw new ValidationError('No podés fusionar un socio consigo mismo');
  const [target, source] = await Promise.all([getMemberRow(targetId), getMemberRow(sourceId)]);
  if (!target) throw new NotFoundError('Socio destino no encontrado');
  if (!source) throw new NotFoundError('Socio origen no encontrado');

  await mergeMembers(targetId, sourceId);
  await recordAudit({
    actorId: actor.id,
    gymId: actor.gymId,
    action: 'member.merged',
    entityType: 'member',
    entityId: targetId,
    metadata: { sourceMemberId: sourceId },
  });
  return getMemberWithHistory(targetId);
}

export async function voidMembershipOfMember(
  memberId: number,
  membershipId: number,
  input: MembershipVoidInput,
  actor: AuthUser,
) {
  const member = await getMemberRow(memberId);
  if (!member) throw new NotFoundError('Socio no encontrado');

  const membership = await getMembershipRow(memberId, membershipId);
  if (!membership) throw new NotFoundError('Cuota no encontrada');
  if (membership.status === 'cancelled') {
    throw new ConflictError('La cuota ya estaba anulada');
  }

  const voided = await voidMembership(memberId, membershipId, input.reason, actor.id);
  if (!voided) throw new ConflictError('No se pudo anular la cuota');

  await recordAudit({
    actorId: actor.id,
    gymId: actor.gymId,
    action: 'membership.cancelled',
    entityType: 'membership',
    entityId: membershipId,
    metadata: { memberId, reason: input.reason },
  });
  return getMemberWithHistory(memberId);
}

export async function editMember(id: number, input: MemberUpdateInput) {
  const existing = await getMemberRow(id);
  if (!existing) throw new NotFoundError('Socio no encontrado');
  await updateMember(id, input);
  return getMemberWithHistory(id);
}

export async function removeMember(id: number) {
  const existing = await getMemberRow(id);
  if (!existing) throw new NotFoundError('Socio no encontrado');
  await archiveMember(id);
}

export async function exportMemberHealth(id: number, actor: AuthUser) {
  const row = await getMemberRow(id);
  if (!row) throw new NotFoundError('Socio no encontrado');
  const health = await getHealthRow(id);
  if (!health) throw new NotFoundError('El socio no tiene datos de salud registrados');

  await recordAudit({
    actorId: actor.id,
    gymId: actor.gymId,
    action: 'member.health.exported',
    entityType: 'member',
    entityId: id,
  });

  return {
    member: {
      id: row.id,
      firstName: row.first_name,
      lastName: row.last_name,
      dni: row.dni,
    },
    exportedAt: new Date().toISOString(),
    health: mapHealthRow(health),
  };
}

export async function removeMemberHealth(id: number, actor: AuthUser) {
  const existing = await getMemberRow(id);
  if (!existing) throw new NotFoundError('Socio no encontrado');
  await deleteHealth(id);
  await recordAudit({
    actorId: actor.id,
    gymId: actor.gymId,
    action: 'member.health.deleted',
    entityType: 'member',
    entityId: id,
  });
}

async function getActiveDayPlan() {
  const plans = (await listPlansRows()).filter((plan) => plan.active);
  const dayPlan = plans.find((plan) => plan.daysPerWeek === 1);
  if (!dayPlan) throw new NotFoundError('No hay un plan de pase por día activo');
  return dayPlan;
}

export async function addMembership(id: number, input: MembershipInput) {
  const member = await getMemberRow(id);
  if (!member) throw new NotFoundError('Socio no encontrado');

  const plan = await getPlanById(input.planId);
  if (!plan || !plan.active) throw new ValidationError('El plan seleccionado no está disponible');

  // El pase por día siempre vence al día siguiente, sin importar lo que mande
  // el cliente.
  const endsOn = plan.days_per_week === 1 ? plusDays(input.startsOn, 1) : input.endsOn;

  await createMembership(
    id,
    plan.id,
    input.amountCents ?? plan.price_cents,
    input.startsOn,
    endsOn,
    input.notes ?? '',
  );

  return getMemberWithHistory(id);
}

/** Registra un pase por día a un socio existente: cobro automático, sin rutina. */
export async function addDayPassForMember(
  id: number,
  input: { date?: string; amountCents?: number; notes?: string },
) {
  const member = await getMemberRow(id);
  if (!member) throw new NotFoundError('Socio no encontrado');

  const dayPlan = await getActiveDayPlan();
  const date = input.date ?? todayISO();

  await createMembership(
    id,
    dayPlan.id,
    input.amountCents ?? dayPlan.priceCents,
    date,
    plusDays(date, 1),
    input.notes || 'Pase por día',
  );

  return getMemberWithHistory(id);
}

export async function addQuickDayPass(input: {
  firstName: string;
  lastName?: string;
  dni?: string;
  phone?: string;
  date?: string;
  amountCents?: number;
  notes?: string;
}) {
  const date = input.date ?? todayISO();
  const dayPlan = await getActiveDayPlan();

  let memberId: number | undefined;
  const dni = (input.dni ?? '').trim();
  if (dni) {
    const existing = await findMembersByKeys({ dni });
    if (existing.length === 1) memberId = existing[0]!.id;
    if (existing.length > 1) {
      throw new ConflictError('Hay más de un socio con ese DNI. Revisá duplicados.');
    }
  }

  if (!memberId) {
    memberId = await createMember({
      firstName: input.firstName,
      lastName: input.lastName ?? '',
      dni,
      birthDate: null,
      phone: input.phone ?? '',
      email: '',
      address: '',
      emergencyName: '',
      emergencyPhone: '',
      notes: input.notes ?? 'Registro rápido (pase por día)',
      status: 'active',
      health: {
        conditions: [],
        injuries: '',
        medications: '',
        medicalClearance: false,
        medicalClearanceExpiresOn: null,
        consentSigned: false,
        notes: '',
      },
    });
  }

  await createMembership(
    memberId,
    dayPlan.id,
    input.amountCents ?? dayPlan.priceCents,
    date,
    plusDays(date, 1),
    input.notes || 'Pase por día',
  );

  return getMemberWithHistory(memberId);
}
