import type { JoinGymInput, ProfileUpdateInput, TrainingLogInput, TrainingQueryInput } from '../../../shared/schemas';
import type { AuthUser } from '../../../shared/types';
import { firstDayOfMonth, today } from '../../shared/dates';
import { ConflictError, NotFoundError, UnauthorizedError, ValidationError } from '../../shared/errors';
import { getMemberDetails, listRoutinesForMember } from '../members/repository';
import { getRoutine } from '../routines/repository';
import { verifyPassword } from '../auth/password';
import { deleteWorkoutLog, findGymBySlug, getGymPaymentInfoForMember, listWorkoutLogs, switchMemberGym, updateMemberProfile, upsertWorkoutLog } from './repository';

function requireMemberId(actor: AuthUser): number {
  if (!actor.memberId) throw new NotFoundError('Socio no encontrado');
  return actor.memberId;
}

export async function getProfile(actor: AuthUser) {
  if (!actor.memberId) throw new NotFoundError('Socio no encontrado');
  const member = await getMemberDetails(actor.memberId);
  if (!member) throw new NotFoundError('Socio no encontrado');
  return member;
}

export function listMyRoutines(actor: AuthUser) {
  if (!actor.memberId) throw new NotFoundError('Socio no encontrado');
  return listRoutinesForMember(actor.memberId);
}

export async function getMyRoutine(actor: AuthUser, id: number) {
  if (!actor.memberId) throw new NotFoundError('Rutina no encontrada');
  const routine = await getRoutine(id);
  if (!routine || routine.memberId !== actor.memberId) {
    throw new NotFoundError('Rutina no encontrada');
  }
  return routine;
}

export async function logTraining(actor: AuthUser, input: TrainingLogInput) {
  const memberId = requireMemberId(actor);
  const routine = await getRoutine(input.routineId);
  if (!routine || routine.memberId !== memberId) {
    throw new NotFoundError('Rutina no encontrada');
  }

  const dayCount = routine.plan.days?.length ?? 0;
  if (input.dayIndex >= dayCount) {
    throw new ValidationError('El día de rutina no existe en esta rutina');
  }

  return upsertWorkoutLog({
    memberId,
    routineId: routine.id,
    routineVersion: routine.version,
    performedOn: input.performedOn ?? today(),
    dayIndex: input.dayIndex,
    durationMinutes: input.durationMinutes ?? null,
    notes: input.notes,
  });
}

export function listTraining(actor: AuthUser, query: TrainingQueryInput) {
  const memberId = requireMemberId(actor);
  const from = query.from ?? firstDayOfMonth();
  const to = query.to ?? today();
  if (from > to) {
    throw new ValidationError('La fecha final no puede ser anterior al inicio');
  }
  return listWorkoutLogs(memberId, from, to);
}

export async function removeTraining(actor: AuthUser, id: number) {
  const memberId = requireMemberId(actor);
  const removed = await deleteWorkoutLog(memberId, id);
  if (!removed) throw new NotFoundError('Registro no encontrado');
}

export async function updateProfile(actor: AuthUser, input: ProfileUpdateInput) {
  const memberId = requireMemberId(actor);
  if (!actor.gymId) throw new ValidationError('La cuenta no tiene gimnasio asignado');
  const row = await updateMemberProfile(memberId, actor.gymId, input);
  if (!row) throw new NotFoundError('Socio no encontrado');
  return getProfile(actor);
}

export async function getGymPaymentInfo(actor: AuthUser) {
  if (!actor.gymId) return { alias: '', cbu: '', holder: '', notes: '' };
  const row = await getGymPaymentInfoForMember(actor.gymId);
  return row ? { alias: row.payment_alias, cbu: row.payment_cbu, holder: row.payment_holder, notes: row.payment_notes } : { alias: '', cbu: '', holder: '', notes: '' };
}

export async function joinGym(actor: AuthUser, input: JoinGymInput) {
  if (!actor.memberId || !actor.gymId) throw new ValidationError('Solo un socio puede cambiar de gimnasio');
  const gym = await findGymBySlug(input.gymSlug);
  if (!gym) throw new NotFoundError('Gimnasio no encontrado');
  if (gym.status === 'suspended') throw new UnauthorizedError('El gimnasio está suspendido');
  if (!gym.member_portal_enabled || !gym.member_portal_password_hash) {
    throw new ConflictError('El portal de socios de ese gimnasio no está habilitado');
  }
  if (!verifyPassword(input.portalPassword, gym.member_portal_password_hash)) {
    throw new UnauthorizedError('La contraseña del gimnasio es incorrecta');
  }
  if (gym.id === actor.gymId) throw new ValidationError('Ya pertenecés a ese gimnasio');

  const profile = await getProfile(actor);
  const result = await switchMemberGym({
    userId: actor.id,
    fromGymId: actor.gymId,
    toGymId: gym.id,
    email: actor.email,
    firstName: profile.firstName,
    lastName: profile.lastName,
    dni: input.dni.trim(),
    phone: profile.phone ?? '',
  });
  if (result.conflict === 'taken') {
    throw new ConflictError('Ese DNI ya tiene una cuenta en ese gimnasio. Ingresá con esa cuenta.');
  }
  return { ok: true as const, gymName: gym.name };
}

