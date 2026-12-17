import type { GymAppearance } from '../../../shared/types';
import { execute, queryOne } from '../../infra/db';
import { getDefaultGymId } from '../../infra/db/tenant';

export type GymPortalRow = {
  slug: string;
  plan: 'basic' | 'premium';
  member_portal_enabled: boolean;
  member_portal_password_hash: string;
};

export type GymAppearanceRow = {
  theme_accent: GymAppearance['themeAccent'];
  admin_display_name: string;
};

export type GymReminderRow = {
  reminders_enabled: boolean;
  reminder_days_before: number;
};

export type GymPaymentInfoRow = {
  payment_alias: string;
  payment_cbu: string;
  payment_holder: string;
  payment_notes: string;
};

export async function getPortalSettings(): Promise<GymPortalRow | undefined> {
  const gymId = await getDefaultGymId();
  return queryOne<GymPortalRow>(
    'SELECT slug, plan, member_portal_enabled, member_portal_password_hash FROM gyms WHERE id = $1',
    [gymId],
  );
}

export async function updatePortalSettings(
  enabled: boolean,
  passwordHash: string | null,
): Promise<void> {
  const gymId = await getDefaultGymId();
  await execute(
    `UPDATE gyms
     SET member_portal_enabled = $1,
         member_portal_password_hash = COALESCE($2, member_portal_password_hash)
     WHERE id = $3`,
    [enabled, passwordHash, gymId],
  );
}

export async function getAppearanceSettings(): Promise<GymAppearanceRow | undefined> {
  const gymId = await getDefaultGymId();
  return queryOne<GymAppearanceRow>(
    'SELECT theme_accent, admin_display_name FROM gyms WHERE id = $1',
    [gymId],
  );
}

export async function updateAppearanceSettings(
  themeAccent: GymAppearance['themeAccent'] | undefined,
  adminDisplayName: string | undefined,
): Promise<GymAppearanceRow> {
  const gymId = await getDefaultGymId();
  const row = await queryOne<GymAppearanceRow>(
    `UPDATE gyms
     SET theme_accent = COALESCE($1, theme_accent),
         admin_display_name = COALESCE($2, admin_display_name)
     WHERE id = $3
     RETURNING theme_accent, admin_display_name`,
    [themeAccent ?? null, adminDisplayName ?? null, gymId],
  );
  return row!;
}

export async function getGymNameById(gymId: number): Promise<string | undefined> {
  const row = await queryOne<{ name: string }>('SELECT name FROM gyms WHERE id = $1', [gymId]);
  return row?.name;
}

export async function getReminderSettingsRow(): Promise<GymReminderRow | undefined> {  const gymId = await getDefaultGymId();
  return queryOne<GymReminderRow>(
    'SELECT reminders_enabled, reminder_days_before FROM gyms WHERE id = $1',
    [gymId],
  );
}

export async function updateReminderSettings(
  enabled: boolean,
  daysBefore: number,
): Promise<GymReminderRow> {
  const gymId = await getDefaultGymId();
  const row = await queryOne<GymReminderRow>(
    `UPDATE gyms
     SET reminders_enabled = $1, reminder_days_before = $2
     WHERE id = $3
     RETURNING reminders_enabled, reminder_days_before`,
    [enabled, daysBefore, gymId],
  );
  return row!;
}

export async function getGymPaymentInfo(): Promise<GymPaymentInfoRow | undefined> {
  const gymId = await getDefaultGymId();
  return queryOne<GymPaymentInfoRow>(
    'SELECT payment_alias, payment_cbu, payment_holder, payment_notes FROM gyms WHERE id = $1',
    [gymId],
  );
}

export async function updateGymPaymentInfo(input: {
  alias: string; cbu: string; holder: string; notes: string;
}): Promise<GymPaymentInfoRow> {
  const gymId = await getDefaultGymId();
  const row = await queryOne<GymPaymentInfoRow>(
    `UPDATE gyms
     SET payment_alias = $1, payment_cbu = $2, payment_holder = $3, payment_notes = $4
     WHERE id = $5
     RETURNING payment_alias, payment_cbu, payment_holder, payment_notes`,
    [input.alias, input.cbu, input.holder, input.notes, gymId],
  );
  return row!;
}
