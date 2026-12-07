import type { TrainingLogInput, TrainingQueryInput } from '../../../shared/schemas';
import type { AuthUser } from '../../../shared/types';
import { firstDayOfMonth, today } from '../../shared/dates';
import { NotFoundError, ValidationError } from '../../shared/errors';
import { getMemberDetails, listRoutinesForMember } from '../members/repository';
import { getRoutine } from '../routines/repository';
import { deleteWorkoutLog, listWorkoutLogs, upsertWorkoutLog } from './repository';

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
