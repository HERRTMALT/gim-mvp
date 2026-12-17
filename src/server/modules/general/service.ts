import type {
  AdminCreateInput,
  AdminUpdateInput,
  GymCreateInput,
  GymStatusInput,
  GymUpdateInput,
  PaymentInfoInput,
  SubscriptionPaymentInput,
  SubscriptionPaymentUpdateInput,
  SubscriptionPaymentVoidInput,
} from '../../../shared/schemas';
import { ConflictError, NotFoundError, ValidationError } from '../../shared/errors';
import { recordAudit } from '../audit/repository';
import { runGymBilling } from '../billing/service';
import { findUserByEmail, revokeUserSessions } from '../auth/repository';
import { hashPassword } from '../auth/password';
import {
  createAdmin,
  createGym,
  createPayment,
  deleteAdmin as deleteAdminRow,
  deleteGym as deleteGymRow,
  findAdmin,
  findPayment,
  getGymById,
  getGymStatus,
  getPlatformPaymentInfo,
  listAdmins,
  listGyms,
  listPayments,
  revokeGymUserSessions,
  seedGymDefaults,
  updateAdmin,
  updateGym,
  updatePaymentFields,
  updatePlatformPaymentInfo,
  voidPayment,
} from './repository';

export function getGyms() {
  return listGyms();
}

function conflict(error: unknown, message: string): never {
  if ((error as { code?: string }).code === '23505') throw new ConflictError(message);
  throw error;
}

export async function addGym(input: GymCreateInput, actorId: number) {
  let gym;
  try {
    gym = await createGym(input);
  } catch (error) {
    return conflict(error, 'Ya existe un gimnasio con ese slug');
  }
  if (gym) {
    await seedGymDefaults(gym.id);
    // Si viene admin inicial, lo creamos en el mismo flujo.
    if (input.adminEmail && input.adminPassword) {
      if (await findUserByEmail(input.adminEmail)) throw new ConflictError('Ese email ya está registrado');
      const admin = await createAdmin(input.adminEmail, hashPassword(input.adminPassword), gym.id);
      await recordAudit({ actorId, gymId: gym.id, action: 'admin.created', entityType: 'user', entityId: admin?.id ?? null });
    }
  }
  await recordAudit({
    actorId,
    gymId: gym?.id ?? null,
    action: 'gym.created',
    entityType: 'gym',
    entityId: gym?.id ?? null,
    metadata: { slug: input.slug },
  });
  return gym;
}

export async function editGym(id: number, input: GymUpdateInput, actorId: number) {
  const current = await getGymById(id);
  if (!current) throw new NotFoundError('Gimnasio no encontrado');
  try {
    const gym = await updateGym(id, input);
    // Plan basic no incluye portal de socios.
    if (input.plan === 'basic') {
      const { execute } = await import('../../infra/db');
      await execute('UPDATE gyms SET member_portal_enabled = false WHERE id = $1', [id]);
    }
    if (input.status === 'suspended' && current.status !== 'suspended') {
      await revokeGymUserSessions(id);
      await recordAudit({ actorId, gymId: id, action: 'gym.suspended', entityType: 'gym', entityId: id });
    } else if (input.status && input.status !== 'suspended' && current.status === 'suspended') {
      await recordAudit({ actorId, gymId: id, action: 'gym.reactivated', entityType: 'gym', entityId: id });
    }
    await recordAudit({
      actorId,
      gymId: id,
      action: 'gym.updated',
      entityType: 'gym',
      entityId: id,
      metadata: { fields: Object.keys(input) },
    });
    // Releer para reflejar cambios derivados (ej. member_portal_enabled forzado por plan basic).
    return input.plan === 'basic' ? await getGymById(id) : gym;
  } catch (error) {
    return conflict(error, 'Ya existe un gimnasio con ese slug');
  }
}

export async function changeGymStatus(id: number, input: GymStatusInput, actorId: number) {
  const gym = await getGymStatus(id);
  if (!gym) throw new NotFoundError('Gimnasio no encontrado');
  const updated = await updateGym(id, { status: input.status });
  if (input.status === 'suspended') await revokeGymUserSessions(id);
  await recordAudit({
    actorId,
    gymId: id,
    action: input.status === 'suspended' ? 'gym.suspended' : 'gym.reactivated',
    entityType: 'gym',
    entityId: id,
  });
  return updated;
}

export function getAdmins() {
  return listAdmins();
}

export async function addAdmin(input: AdminCreateInput, actorId: number) {
  const gym = await getGymStatus(input.gymId);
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
    return conflict(error, 'Ese email ya está registrado');
  }
}

export async function editAdmin(id: number, input: AdminUpdateInput, actorId: number) {
  const admin = await findAdmin(id);
  if (!admin) throw new NotFoundError('Admin no encontrado');

  let currentGymId = admin.gym_id;

  if (input.gymId !== undefined && input.gymId !== admin.gym_id) {
    const gym = await getGymStatus(input.gymId);
    if (!gym) throw new ValidationError('El gimnasio no existe');
    if (gym.status === 'suspended') throw new ValidationError('El gimnasio está suspendido');
    await updateAdmin(id, { gymId: input.gymId });
    await revokeUserSessions(id);
    await recordAudit({
      actorId,
      gymId: input.gymId,
      action: 'admin.updated',
      entityType: 'user',
      entityId: id,
      metadata: { field: 'gym_id', from: admin.gym_id, to: input.gymId },
    });
    currentGymId = input.gymId;
  }

  if (input.email !== undefined && input.email !== admin.email) {
    const existing = await findUserByEmail(input.email);
    if (existing && existing.id !== id) throw new ConflictError('Ese email ya está registrado');
    try {
      await updateAdmin(id, { email: input.email });
    } catch (error) {
      return conflict(error, 'Ese email ya está registrado');
    }
    await recordAudit({
      actorId,
      gymId: currentGymId,
      action: 'admin.updated',
      entityType: 'user',
      entityId: id,
      metadata: { field: 'email' },
    });
  }

  if (input.status !== undefined) {
    await updateAdmin(id, { status: input.status });
    if (input.status === 'disabled') await revokeUserSessions(id);
    await recordAudit({
      actorId,
      gymId: currentGymId,
      action: input.status === 'disabled' ? 'admin.disabled' : 'admin.reactivated',
      entityType: 'user',
      entityId: id,
    });
  }

  if (input.mustChangePassword !== undefined) {
    await updateAdmin(id, { mustChangePassword: input.mustChangePassword });
    if (input.mustChangePassword) await revokeUserSessions(id);
    await recordAudit({
      actorId,
      gymId: currentGymId,
      action: input.mustChangePassword
        ? 'admin.force_password_change'
        : 'admin.force_password_change_cleared',
      entityType: 'user',
      entityId: id,
    });
  }

  if (input.password) {
    await updateAdmin(id, { passwordHash: hashPassword(input.password) });
    await revokeUserSessions(id);
    await recordAudit({
      actorId,
      gymId: currentGymId,
      action: 'admin.password_reset',
      entityType: 'user',
      entityId: id,
    });
  }

  return findAdmin(id);
}

export async function getPayments(gymId: number) {
  const gym = await getGymStatus(gymId);
  if (!gym) throw new NotFoundError('Gimnasio no encontrado');
  return listPayments(gymId);
}

export async function getPaymentInfo() {
  const row = await getPlatformPaymentInfo();
  return row ? { alias: row.payment_alias, cbu: row.payment_cbu, holder: row.payment_holder, notes: row.payment_notes } : { alias: '', cbu: '', holder: '', notes: '' };
}

export async function setPaymentInfo(input: PaymentInfoInput, actorId: number) {
  const row = await updatePlatformPaymentInfo(input);
  await recordAudit({ actorId, gymId: null, action: 'platform.payment_info_updated', entityType: 'platform_settings', entityId: 1 });
  return { alias: row.payment_alias, cbu: row.payment_cbu, holder: row.payment_holder, notes: row.payment_notes };
}

export async function runBillingNow(actorId: number) {
  const result = await runGymBilling();
  await recordAudit({
    actorId,
    gymId: null,
    action: 'gym.billing_run',
    entityType: 'gym',
    entityId: null,
    metadata: {
      evaluated: result.evaluated,
      dueSoon: result.dueSoon,
      suspended: result.suspended,
      emailsSent: result.emailsSent,
      emailsFailed: result.emailsFailed,
      emailsNotConfigured: result.emailsNotConfigured,
    },
  });
  return result;
}

export async function addPayment(
  gymId: number,
  input: SubscriptionPaymentInput,
  actorId: number,
) {
  const gym = await getGymStatus(gymId);
  if (!gym) throw new NotFoundError('Gimnasio no encontrado');
  const payment = await createPayment(gymId, actorId, input);
  await recordAudit({
    actorId,
    gymId,
    action: 'subscription_payment.created',
    entityType: 'subscription_payment',
    entityId: payment?.id ?? null,
    metadata: { periodStart: input.periodStart, periodEnd: input.periodEnd, amountCents: input.amountCents },
  });
  return payment;
}

export async function editPayment(
  gymId: number,
  paymentId: number,
  input: SubscriptionPaymentUpdateInput,
  actorId: number,
) {
  const gym = await getGymStatus(gymId);
  if (!gym) throw new NotFoundError('Gimnasio no encontrado');
  const existing = await findPayment(gymId, paymentId);
  if (!existing) throw new NotFoundError('Pago no encontrado');
  if (existing.voided_at) throw new ConflictError('El pago está anulado; no se puede editar');
  const payment = await updatePaymentFields(gymId, paymentId, input);
  if (!payment) throw new ConflictError('No se pudo editar el pago');
  await recordAudit({
    actorId,
    gymId,
    action: 'subscription_payment.updated',
    entityType: 'subscription_payment',
    entityId: paymentId,
    metadata: { periodEnd: input.periodEnd, amountCents: input.amountCents },
  });
  return payment;
}

export async function voidGymPayment(
  gymId: number,
  paymentId: number,
  input: SubscriptionPaymentVoidInput,
  actorId: number,
) {
  const gym = await getGymStatus(gymId);
  if (!gym) throw new NotFoundError('Gimnasio no encontrado');
  const existing = await findPayment(gymId, paymentId);
  if (!existing) throw new NotFoundError('Pago no encontrado');
  if (existing.voided_at) throw new ConflictError('El pago ya está anulado');
  const payment = await voidPayment(gymId, paymentId, actorId, input.reason);
  if (!payment) throw new ConflictError('No se pudo anular el pago');
  await recordAudit({
    actorId,
    gymId,
    action: 'subscription_payment.voided',
    entityType: 'subscription_payment',
    entityId: paymentId,
    metadata: { reason: input.reason, periodEnd: existing.period_end, amountCents: existing.amount_cents },
  });
  return payment;
}

export async function removeAdmin(id: number, actorId: number) {
  const admin = await findAdmin(id);
  if (!admin) throw new NotFoundError('Admin no encontrado');
  await revokeUserSessions(id);
  await deleteAdminRow(id);
  await recordAudit({
    actorId,
    gymId: admin.gym_id,
    action: 'admin.deleted',
    entityType: 'user',
    entityId: id,
    metadata: { email: admin.email },
  });
  return { id };
}

export async function removeGym(id: number, actorId: number) {
  const gym = await getGymById(id);
  if (!gym) throw new NotFoundError('Gimnasio no encontrado');
  await recordAudit({
    actorId,
    gymId: null,
    action: 'gym.deleted',
    entityType: 'gym',
    entityId: id,
    metadata: { name: gym.name, slug: gym.slug },
  });
  await deleteGymRow(id);
  return { id };
}
