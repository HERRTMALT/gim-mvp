import type { AdminCreateInput } from '../../../shared/schemas';
import { ConflictError, ValidationError } from '../../shared/errors';
import { recordAudit } from '../audit/repository';
import { findUserByEmail } from '../auth/repository';
import { hashPassword } from '../auth/password';
import { createAdmin, getGymById, listAdmins, listGyms } from './repository';

export function getGyms() {
  return listGyms();
}

export function getAdmins() {
  return listAdmins();
}

export async function addAdmin(input: AdminCreateInput, actorId: number) {
  const gym = await getGymById(input.gymId);
  if (!gym) throw new ValidationError('El gimnasio no existe');
  if (gym.status === 'suspended') throw new ValidationError('El gimnasio está suspendido');
  if (await findUserByEmail(input.email)) throw new ConflictError('Ese email ya está registrado');

  try {
    const admin = await createAdmin(input.email, hashPassword(input.password), input.gymId);
    await recordAudit({
      actorId,
      gymId: input.gymId,
      action: 'admin.created',
      entityType: 'user',
      entityId: admin?.id ?? null,
    });
    return admin;
  } catch (error) {
    if ((error as { code?: string }).code === '23505') {
      throw new ConflictError('Ese email ya está registrado');
    }
    throw error;
  }
}
