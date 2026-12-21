import type {
  DeleteAccountInput,
  JoinGymInput,
  ProfileUpdateInput,
  TrainingLogInput,
  TrainingQueryInput,
} from '../../../shared/schemas';
import type { AuthUser, AvailableGym, Member, ThemeAccent } from '../../../shared/types';
import { firstDayOfMonth, toIso, today } from '../../shared/dates';
import { gymAccessBlockedReason } from '../../shared/billing';
import { ConflictError, NotFoundError, UnauthorizedError, ValidationError } from '../../shared/errors';
import { findUserById } from '../auth/repository';
import { verifyPassword } from '../auth/password';
import { recordAudit } from '../audit/repository';
import { getMemberDetails, listRoutinesForMember } from '../members/repository';
import { getRoutine } from '../routines/repository';
import {
  deleteUnlinkedUser,
  deleteWorkoutLog,
  findGymForJoin,
  getGymPaymentInfoForMember,
  joinGymForUser,
  leaveGymForMember,
  listPortalGyms,
  listWorkoutLogs,
  updateAccountProfile,
  upsertWorkoutLog,
} from './repository';

function requireMemberId(actor: AuthUser): number {
  if (!actor.memberId) throw new NotFoundError('Socio no encontrado');
  return actor.memberId;
}

/** Perfil de una cuenta que todavía no eligió gimnasio (o se dio de baja). */
function accountProfile(user: NonNullable<Awaited<ReturnType<typeof findUserById>>>): Member {
  return {
    id: user.member_id ?? 0,
    firstName: user.first_name,
    lastName: user.last_name,
    dni: user.dni || null,
    birthDate: null,
    phone: user.phone || null,
    email: user.email,
    address: null,
    emergencyName: null,
    emergencyPhone: null,
    notes: null,
    status: 'active',
    createdAt: toIso(user.created_at),
    updatedAt: toIso(user.updated_at),
    health: null,
    currentMembership: null,
  };
}

export async function getProfile(actor: AuthUser): Promise<Member> {
  if (actor.memberId && actor.gymId) {
    const member = await getMemberDetails(actor.memberId);
    if (!member) throw new NotFoundError('Socio no encontrado');
    return member;
  }

  const user = await findUserById(actor.id);
  if (!user) throw new NotFoundError('Cuenta no encontrada');
  return accountProfile(user);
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
  const updated = await updateAccountProfile({
    userId: actor.id,
    memberId: actor.memberId,
    gymId: actor.gymId,
    firstName: input.firstName,
    lastName: input.lastName,
    dni: input.dni,
    phone: input.phone,
  });
  if (!updated) throw new NotFoundError('Cuenta no encontrada');
  return getProfile(actor);
}

export async function getGymPaymentInfo(actor: AuthUser) {
  if (!actor.gymId) return { alias: '', cbu: '', holder: '', notes: '' };
  const row = await getGymPaymentInfoForMember(actor.gymId);
  return row ? { alias: row.payment_alias, cbu: row.payment_cbu, holder: row.payment_holder, notes: row.payment_notes } : { alias: '', cbu: '', holder: '', notes: '' };
}

export async function listAvailableGyms(): Promise<AvailableGym[]> {
  const todayIso = today();
  const rows = await listPortalGyms();
  return rows
    .filter(
      (gym) =>
        gymAccessBlockedReason(
          {
            status: gym.status,
            monthly_price_cents: gym.monthly_price_cents,
            paid_until: gym.paid_until,
            grace_days: gym.grace_days,
          },
          todayIso,
        ) === null,
    )
    .map((gym) => ({
      id: gym.id,
      name: gym.name,
      themeAccent: gym.theme_accent as ThemeAccent,
    }));
}

export async function joinGym(actor: AuthUser, input: JoinGymInput) {
  if (actor.role !== 'member') {
    throw new ValidationError('Solo un socio puede unirse a un gimnasio');
  }
  if (actor.gymId !== null || actor.memberId !== null) {
    throw new ConflictError('Ya pertenecés a un gimnasio. Date de baja primero para cambiarte.');
  }

  const gym = await findGymForJoin(input.gymId);
  if (!gym) throw new NotFoundError('Gimnasio no encontrado');

  const reason = gymAccessBlockedReason(
    {
      status: gym.status,
      monthly_price_cents: gym.monthly_price_cents,
      paid_until: gym.paid_until,
      grace_days: gym.grace_days,
    },
    today(),
  );
  if (reason) throw new UnauthorizedError(reason);
  if (!gym.member_portal_enabled || !gym.member_portal_password_hash) {
    throw new ConflictError('El portal de socios de ese gimnasio no está habilitado');
  }
  if (!verifyPassword(input.portalPassword, gym.member_portal_password_hash)) {
    throw new UnauthorizedError('La contraseña del gimnasio es incorrecta');
  }

  const user = await findUserById(actor.id);
  if (!user) throw new NotFoundError('Cuenta no encontrada');

  const result = await joinGymForUser({
    userId: actor.id,
    gymId: gym.id,
    email: user.email,
    firstName: user.first_name,
    lastName: user.last_name,
    dni: user.dni.trim(),
    phone: user.phone.trim(),
  });

  if (result.conflict === 'ambiguous') {
    throw new ConflictError(
      'Hay más de un socio con esos datos en ese gimnasio. Pedile al gimnasio que revise tu ficha.',
    );
  }
  if (result.conflict === 'taken') {
    throw new ConflictError('Ese socio ya tiene una cuenta en ese gimnasio. Ingresá con esa cuenta.');
  }
  if (result.conflict === 'already') {
    throw new ConflictError('Ya pertenecés a un gimnasio. Date de baja primero para cambiarte.');
  }
  if (result.conflict === 'notfound') throw new NotFoundError('Cuenta no encontrada');

  await recordAudit({
    actorId: actor.id,
    gymId: gym.id,
    action: 'member.joined_gym',
    entityType: 'member',
    entityId: result.memberId ?? null,
    metadata: { reactivated: Boolean(result.reactivated) },
  });

  return { ok: true as const, gymName: gym.name };
}

export async function leaveGym(actor: AuthUser) {
  if (actor.role !== 'member' || !actor.gymId || !actor.memberId) {
    throw new ValidationError('No pertenecés a ningún gimnasio');
  }

  const result = await leaveGymForMember({
    userId: actor.id,
    memberId: actor.memberId,
    gymId: actor.gymId,
    today: today(),
  });
  if (result.conflict === 'not_linked') {
    throw new ConflictError('La cuenta no está vinculada a ese gimnasio. Actualizá la página e intentá de nuevo.');
  }
  if (result.conflict === 'no_membership') {
    throw new ConflictError(
      'Para darte de baja necesitás tener una cuota vigente: ya tenés cuota o rutinas registradas en este gimnasio. Regularizá tu cuota con el gimnasio.',
    );
  }

  await recordAudit({
    actorId: actor.id,
    gymId: actor.gymId,
    action: 'member.left_gym',
    entityType: 'member',
    entityId: actor.memberId,
  });

  return { ok: true as const };
}

export async function deleteAccount(actor: AuthUser, input: DeleteAccountInput) {
  if (actor.role !== 'member') {
    throw new ValidationError('Solo un socio puede eliminar su cuenta desde el portal');
  }
  if (actor.gymId !== null || actor.memberId !== null) {
    throw new ConflictError('Primero date de baja del gimnasio para eliminar tu cuenta.');
  }

  const user = await findUserById(actor.id);
  if (!user) throw new NotFoundError('Cuenta no encontrada');
  if (!verifyPassword(input.password, user.password_hash)) {
    throw new UnauthorizedError('La contraseña actual es incorrecta');
  }

  const deleted = await deleteUnlinkedUser(actor.id);
  if (!deleted) {
    throw new ConflictError('La cuenta sigue vinculada a un gimnasio. Date de baja primero.');
  }

  // El usuario ya no existe: la auditoría queda sin actor y conserva el evento.
  await recordAudit({
    actorId: null,
    gymId: null,
    action: 'account.deleted',
    entityType: 'user',
    entityId: actor.id,
  });

  return { ok: true as const };
}
