import type { AuthUser } from '../../../shared/types';
import { NotFoundError } from '../../shared/errors';
import { getMemberDetails, listRoutinesForMember } from '../members/repository';
import { getRoutine } from '../routines/repository';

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
