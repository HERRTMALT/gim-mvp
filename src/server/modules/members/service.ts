import type { MemberInput, MemberUpdateInput, MembershipInput } from '../../../shared/schemas';
import type { AuthUser } from '../../../shared/types';
import { NotFoundError, ValidationError } from '../../shared/errors';
import { getPlanById } from '../plans/repository';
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
  getMemberships,
  listMembers,
  listRoutinesForMember,
  updateMember,
} from './repository';
import { mapHealthRow, mapMember } from '../../shared/mappers';

export function searchMembers(query: string, status?: Parameters<typeof listMembers>[1]) {
  return listMembers(query, status);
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
  const id = await createMember(input);
  return getMemberWithHistory(id);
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

export async function addMembership(id: number, input: MembershipInput) {
  const member = await getMemberRow(id);
  if (!member) throw new NotFoundError('Socio no encontrado');

  const plan = await getPlanById(input.planId);
  if (!plan || !plan.active) throw new ValidationError('El plan seleccionado no está disponible');

  await createMembership(
    id,
    plan.id,
    plan.price_cents,
    input.startsOn,
    input.endsOn,
    input.notes ?? '',
  );

  return getMemberWithHistory(id);
}
