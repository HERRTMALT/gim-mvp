import type {
  GymAppearanceInput,
  GymReminderSettingsInput,
  GymUserPasswordResetInput,
  PaymentInfoInput,
  PortalSettingsInput,
  GymUserUpdateInput,
} from '../../../shared/schemas';
import type { GymAppearance, GymReminderSettings, GymUserAccount, PaymentInfo } from '../../../shared/types';
import { NotFoundError, ValidationError } from '../../shared/errors';
import { recordAudit } from '../audit/repository';
import { getPlatformPaymentInfo } from '../general/repository';
import {
  findGymMemberUser,
  listGymMemberUsers,
  resetUserPasswordByAdmin,
  revokeUserSessions,
  setMustChangePassword,
  setUserStatus,
  type GymUserRow,
} from '../auth/repository';
import { hashPassword } from '../auth/password';
import {
  getAppearanceSettings,
  getGymPaymentInfo,
  getPortalSettings,
  getReminderSettingsRow,
  updateAppearanceSettings,
  updateGymPaymentInfo,
  updatePortalSettings,
  updateReminderSettings,
} from './repository';

function mapAccount(row: GymUserRow): GymUserAccount {
  return {
    id: row.id,
    memberId: row.member_id,
    firstName: row.first_name,
    lastName: row.last_name,
    email: row.email,
    status: row.status,
    mustChangePassword: Boolean(row.must_change_password),
    lastLoginAt: row.last_login_at ? new Date(row.last_login_at).toISOString() : null,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

export async function getPortal() {
  const settings = await getPortalSettings();
  return {
    slug: settings?.slug ?? '',
    plan: settings?.plan ?? 'basic',
    enabled: Boolean(settings?.member_portal_enabled),
    hasPassword: Boolean(settings?.member_portal_password_hash),
  };
}

export async function setPortal(input: PortalSettingsInput, actorId: number, gymId: number | null) {
  const current = await getPortalSettings();
  if (current?.plan === 'basic' && input.enabled) {
    throw new ValidationError('El plan Basic no incluye portal de socios. Actualizá a Premium.');
  }
  if (input.enabled && !input.password && !current?.member_portal_password_hash) {
    throw new ValidationError('Definí una contraseña para habilitar el portal');
  }

  await updatePortalSettings(input.enabled, input.password ? hashPassword(input.password) : null);
  await recordAudit({
    actorId,
    gymId,
    action: 'portal.updated',
    entityType: 'gym',
    metadata: { enabled: input.enabled },
  });
  return getPortal();
}

export async function getAppearance(): Promise<GymAppearance> {
  const row = await getAppearanceSettings();
  return {
    themeAccent: row?.theme_accent ?? 'emerald',
    adminDisplayName: row?.admin_display_name ?? '',
  };
}

export async function setAppearance(
  input: GymAppearanceInput,
  actorId: number,
  gymId: number | null,
): Promise<GymAppearance> {
  const row = await updateAppearanceSettings(input.themeAccent, input.adminDisplayName);
  await recordAudit({
    actorId,
    gymId,
    action: 'gym.appearance_updated',
    entityType: 'gym',
    metadata: { themeAccent: row.theme_accent },
  });
  return { themeAccent: row.theme_accent, adminDisplayName: row.admin_display_name };
}

export async function listAccounts(input: { limit: number; offset: number }) {
  const page = await listGymMemberUsers(input.limit, input.offset);
  return { items: page.items.map(mapAccount), total: page.total };
}

export async function updateAccount(
  id: number,
  input: GymUserUpdateInput,
  actor: { id: number; gymId: number | null },
): Promise<void> {
  const row = await findGymMemberUser(id);
  if (!row) throw new NotFoundError('Cuenta no encontrada');

  if (input.status !== undefined) {
    await setUserStatus(id, input.status);
    if (input.status === 'disabled') await revokeUserSessions(id);
    await recordAudit({
      actorId: actor.id,
      gymId: actor.gymId,
      action: input.status === 'disabled' ? 'user.disabled' : 'user.reactivated',
      entityType: 'user',
      entityId: id,
    });
  }

  if (input.mustChangePassword !== undefined) {
    await setMustChangePassword(id, input.mustChangePassword);
    // Al forzar el cambio se cortan las sesiones abiertas.
    if (input.mustChangePassword) await revokeUserSessions(id);
    await recordAudit({
      actorId: actor.id,
      gymId: actor.gymId,
      action: input.mustChangePassword
        ? 'user.force_password_change'
        : 'user.force_password_change_cleared',
      entityType: 'user',
      entityId: id,
    });
  }
}

export async function resetAccountPassword(
  id: number,
  input: GymUserPasswordResetInput,
  actor: { id: number; gymId: number | null },
): Promise<void> {
  const row = await findGymMemberUser(id);
  if (!row) throw new NotFoundError('Cuenta no encontrada');

  await resetUserPasswordByAdmin(id, hashPassword(input.password));
  await recordAudit({
    actorId: actor.id,
    gymId: actor.gymId,
    action: 'user.password_reset',
    entityType: 'user',
    entityId: id,
  });
}

export async function getReminderSettings(): Promise<GymReminderSettings> {
  const row = await getReminderSettingsRow();
  return {
    enabled: row?.reminders_enabled ?? true,
    daysBefore: row?.reminder_days_before ?? 3,
  };
}

export async function setReminderSettings(
  input: GymReminderSettingsInput,
  actor: { id: number; gymId: number | null },
): Promise<GymReminderSettings> {
  const row = await updateReminderSettings(input.enabled, input.daysBefore);
  await recordAudit({
    actorId: actor.id,
    gymId: actor.gymId,
    action: 'gym.reminders_updated',
    entityType: 'gym',
    metadata: { enabled: input.enabled, daysBefore: input.daysBefore },
  });
  return { enabled: row.reminders_enabled, daysBefore: row.reminder_days_before };
}

function mapPaymentInfo(row: { payment_alias: string; payment_cbu: string; payment_holder: string; payment_notes: string }): PaymentInfo {
  return { alias: row.payment_alias, cbu: row.payment_cbu, holder: row.payment_holder, notes: row.payment_notes };
}

export async function getPlatformPaymentInfoForAdmin(): Promise<PaymentInfo> {
  const row = await getPlatformPaymentInfo();
  return row ? { alias: row.payment_alias, cbu: row.payment_cbu, holder: row.payment_holder, notes: row.payment_notes } : { alias: '', cbu: '', holder: '', notes: '' };
}

export async function getPaymentInfo(): Promise<PaymentInfo> {
  const row = await getGymPaymentInfo();
  return row ? mapPaymentInfo(row) : { alias: '', cbu: '', holder: '', notes: '' };
}

export async function setPaymentInfo(input: PaymentInfoInput, actor: { id: number; gymId: number | null }): Promise<PaymentInfo> {
  const row = await updateGymPaymentInfo(input);
  await recordAudit({
    actorId: actor.id,
    gymId: actor.gymId,
    action: 'gym.payment_info_updated',
    entityType: 'gym',
  });
  return mapPaymentInfo(row);
}
