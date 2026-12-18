import { execute, queryAll, queryOne, transaction } from '../../infra/db';

export type GymRow = {
  id: number;
  name: string;
  slug: string;
  status: 'trial' | 'active' | 'suspended';
  plan: 'basic' | 'premium';
  member_portal_enabled: boolean;
  monthly_price_cents: number;
  paid_until: string | null;
  grace_days: number;
  contact_name: string;
  contact_email: string;
  contact_phone: string;
  notes: string;
  active_members: number;
  expiring_soon: number;
  created_at: string | Date;
};

export type AdminRow = {
  id: number;
  email: string;
  gym_id: number;
  status: 'active' | 'disabled';
  must_change_password: boolean;
  last_login_at: string | Date | null;
  created_at: string | Date;
  gym_name: string | null;
};

export type SubscriptionPaymentRow = {
  id: number;
  gym_id: number;
  period_start: string;
  period_end: string;
  amount_cents: number;
  method: string;
  reference: string;
  notes: string;
  approved_at: string | Date;
  created_at: string | Date;
  voided_at: string | Date | null;
  voided_by: number | null;
  void_reason: string;
};

const GYM_SELECT = `
  SELECT g.id, g.name, g.slug, g.status, g.plan, g.member_portal_enabled,
         g.monthly_price_cents, g.paid_until, g.grace_days,
         g.contact_name, g.contact_email, g.contact_phone, g.notes, g.created_at,
         COALESCE(m.active_members, 0)::int AS active_members,
         COALESCE(m.expiring_soon, 0)::int AS expiring_soon
  FROM gyms g
  LEFT JOIN (
    SELECT gym_id,
      count(*) FILTER (
        WHERE status = 'active' AND ends_on >= current_date
      )::int AS active_members,
      count(*) FILTER (
        WHERE status = 'active' AND ends_on >= current_date AND ends_on <= current_date + 7
      )::int AS expiring_soon
    FROM memberships
    GROUP BY gym_id
  ) m ON m.gym_id = g.id`;

export function listGyms(): Promise<GymRow[]> {
  return queryAll<GymRow>(`${GYM_SELECT} ORDER BY g.name`);
}

export function getGymById(id: number): Promise<GymRow | undefined> {
  return queryOne<GymRow>(`${GYM_SELECT} WHERE g.id = $1`, [id]);
}

export function getGymStatus(id: number): Promise<{ id: number; status: string } | undefined> {
  return queryOne('SELECT id, status FROM gyms WHERE id = $1', [id]);
}

export async function createGym(input: {
  name: string;
  slug: string;
  plan: string;
  status: string;
  monthlyPriceCents: number;
  graceDays: number;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  notes: string;
}): Promise<GymRow | undefined> {
  const row = await queryOne<{ id: number }>(
    `INSERT INTO gyms (
       name, slug, plan, status, monthly_price_cents, grace_days,
       contact_name, contact_email, contact_phone, notes
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
     RETURNING id`,
    [
      input.name,
      input.slug,
      input.plan,
      input.status,
      input.monthlyPriceCents,
      input.graceDays,
      input.contactName,
      input.contactEmail,
      input.contactPhone,
      input.notes,
    ],
  );
  return row ? getGymById(row.id) : undefined;
}

export async function updateGym(
  id: number,
  input: Partial<{
    name: string;
    slug: string;
    plan: string;
    status: string;
    monthlyPriceCents: number;
    graceDays: number;
    contactName: string;
    contactEmail: string;
    contactPhone: string;
    notes: string;
  }>,
): Promise<GymRow | undefined> {
  const fields: string[] = [];
  const values: Array<string | number> = [];
  const map = {
    name: input.name,
    slug: input.slug,
    plan: input.plan,
    status: input.status,
    monthly_price_cents: input.monthlyPriceCents,
    grace_days: input.graceDays,
    contact_name: input.contactName,
    contact_email: input.contactEmail,
    contact_phone: input.contactPhone,
    notes: input.notes,
  } as const;
  const columns = [
    'name',
    'slug',
    'plan',
    'status',
    'monthly_price_cents',
    'grace_days',
    'contact_name',
    'contact_email',
    'contact_phone',
    'notes',
  ] as const;
  for (const column of columns) {
    const value = map[column];
    if (value === undefined) continue;
    values.push(value);
    fields.push(`${column} = $${values.length}`);
  }
  if (fields.length === 0) return getGymById(id);
  values.push(id);
  await execute(`UPDATE gyms SET ${fields.join(', ')} WHERE id = $${values.length}`, values);
  return getGymById(id);
}

export function listAdmins(): Promise<AdminRow[]> {
  return queryAll<AdminRow>(
    `SELECT u.id, u.email, u.gym_id, u.status, u.must_change_password,
            u.last_login_at, u.created_at, g.name AS gym_name
     FROM users u
     LEFT JOIN gyms g ON g.id = u.gym_id
     WHERE u.role = 'admin'
     ORDER BY u.created_at DESC`,
  );
}

export function findAdmin(id: number): Promise<AdminRow | undefined> {
  return queryOne<AdminRow>(
    `SELECT u.id, u.email, u.gym_id, u.status, u.must_change_password,
            u.last_login_at, u.created_at, g.name AS gym_name
     FROM users u
     LEFT JOIN gyms g ON g.id = u.gym_id
     WHERE u.id = $1 AND u.role = 'admin'`,
    [id],
  );
}

export function createAdmin(
  email: string,
  passwordHash: string,
  gymId: number,
): Promise<{ id: number; email: string; gym_id: number; status: string } | undefined> {
  return queryOne(
    `INSERT INTO users (gym_id, email, password_hash, role, status, must_change_password)
     VALUES ($1, $2, $3, 'admin', 'active', false)
     RETURNING id, email, gym_id, status`,
    [gymId, email, passwordHash],
  );
}

export async function updateAdmin(
  id: number,
  input: { email?: string; status?: string; mustChangePassword?: boolean; passwordHash?: string; gymId?: number },
): Promise<void> {
  const fields: string[] = [];
  const values: Array<string | number | boolean> = [];
  const map = {
    email: input.email,
    status: input.status,
    must_change_password: input.mustChangePassword,
    gym_id: input.gymId,
  } as const;
  const columns = ['email', 'status', 'must_change_password', 'gym_id'] as const;
  for (const column of columns) {
    const value = map[column];
    if (value === undefined) continue;
    values.push(value);
    fields.push(`${column} = $${values.length}`);
  }
  if (input.passwordHash !== undefined) {
    values.push(input.passwordHash);
    fields.push(`password_hash = $${values.length}`);
    fields.push('failed_attempts = 0');
    fields.push('locked_until = null');
  }
  if (fields.length === 0) return;
  values.push(id);
  await execute(`UPDATE users SET ${fields.join(', ')} WHERE id = $${values.length} AND role = 'admin'`, values);
}

export function listPayments(gymId: number): Promise<SubscriptionPaymentRow[]> {
  return queryAll<SubscriptionPaymentRow>(
    `SELECT id, gym_id, period_start, period_end, amount_cents, method, reference, notes, approved_at, created_at,
            voided_at, voided_by, void_reason
     FROM subscription_payments WHERE gym_id = $1 ORDER BY approved_at DESC, id DESC`,
    [gymId],
  );
}

export async function createPayment(
  gymId: number,
  actorId: number,
  input: { periodStart: string; periodEnd: string; amountCents: number; method: string; reference: string; notes: string },
): Promise<SubscriptionPaymentRow | undefined> {
  return transaction(async () => {
    const payment = await queryOne<SubscriptionPaymentRow>(
      `INSERT INTO subscription_payments (
         gym_id, period_start, period_end, amount_cents, method, reference, notes, approved_by
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       RETURNING id, gym_id, period_start, period_end, amount_cents, method, reference, notes, approved_at, created_at,
                 voided_at, voided_by, void_reason`,
      [gymId, input.periodStart, input.periodEnd, input.amountCents, input.method, input.reference, input.notes, actorId],
    );
    // El pago aprobado extiende paid_until al fin del período pagado.
    // Si la licencia queda vigente (paid_until + gracia >= hoy), se reactiva.
    await execute(
      `UPDATE gyms
       SET paid_until = GREATEST(COALESCE(paid_until, $2::date), $2::date),
           status = CASE
             WHEN status = 'suspended'
              AND (GREATEST(COALESCE(paid_until, $2::date), $2::date) + (grace_days * interval '1 day')) >= current_date
             THEN 'active'
             ELSE status
           END
       WHERE id = $1`,
      [gymId, input.periodEnd],
    );
    return payment;
  });
}

export async function voidPayment(
  gymId: number,
  paymentId: number,
  actorId: number,
  reason: string,
): Promise<SubscriptionPaymentRow | undefined> {
  return transaction(async () => {
    const payment = await queryOne<SubscriptionPaymentRow>(
      `UPDATE subscription_payments
       SET voided_at = now(), voided_by = $3, void_reason = $4
       WHERE id = $1 AND gym_id = $2 AND voided_at IS NULL
       RETURNING id, gym_id, period_start, period_end, amount_cents, method, reference, notes, approved_at, created_at,
                 voided_at, voided_by, void_reason`,
      [paymentId, gymId, actorId, reason],
    );
    if (!payment) return undefined;
    // Recalcula paid_until en base a pagos vigentes (no anulados).
    await execute(
      `UPDATE gyms
       SET paid_until = (
         SELECT MAX(period_end) FROM subscription_payments
         WHERE gym_id = $1 AND voided_at IS NULL
       )
       WHERE id = $1`,
      [gymId],
    );
    return payment;
  });
}

export function findPayment(gymId: number, paymentId: number): Promise<SubscriptionPaymentRow | undefined> {
  return queryOne<SubscriptionPaymentRow>(
    `SELECT id, gym_id, period_start, period_end, amount_cents, method, reference, notes, approved_at, created_at,
            voided_at, voided_by, void_reason
     FROM subscription_payments WHERE gym_id = $1 AND id = $2`,
    [gymId, paymentId],
  );
}

export type PlatformPaymentInfoRow = {
  payment_alias: string;
  payment_cbu: string;
  payment_holder: string;
  payment_notes: string;
};

export async function getPlatformPaymentInfo(): Promise<PlatformPaymentInfoRow | undefined> {
  return queryOne<PlatformPaymentInfoRow>(
    'SELECT payment_alias, payment_cbu, payment_holder, payment_notes FROM platform_settings WHERE id = 1',
  );
}

export async function updatePlatformPaymentInfo(input: { alias: string; cbu: string; holder: string; notes: string }): Promise<PlatformPaymentInfoRow> {
  const row = await queryOne<PlatformPaymentInfoRow>(
    `UPDATE platform_settings
     SET payment_alias = $1, payment_cbu = $2, payment_holder = $3, payment_notes = $4, updated_at = now()
     WHERE id = 1
     RETURNING payment_alias, payment_cbu, payment_holder, payment_notes`,
    [input.alias, input.cbu, input.holder, input.notes],
  );
  return row!;
}

export async function updatePaymentFields(
  gymId: number,
  paymentId: number,
  input: { periodStart: string; periodEnd: string; amountCents: number; method: string; reference: string; notes: string },
): Promise<SubscriptionPaymentRow | undefined> {
  return transaction(async () => {
    const payment = await queryOne<SubscriptionPaymentRow>(
      `UPDATE subscription_payments
       SET period_start = $3, period_end = $4, amount_cents = $5, method = $6, reference = $7, notes = $8
       WHERE id = $1 AND gym_id = $2 AND voided_at IS NULL
       RETURNING id, gym_id, period_start, period_end, amount_cents, method, reference, notes, approved_at, created_at,
                 voided_at, voided_by, void_reason`,
      [paymentId, gymId, input.periodStart, input.periodEnd, input.amountCents, input.method, input.reference, input.notes],
    );
    if (!payment) return undefined;
    await execute(
      `UPDATE gyms
       SET paid_until = (
         SELECT MAX(period_end) FROM subscription_payments
         WHERE gym_id = $1 AND voided_at IS NULL
       )
       WHERE id = $1`,
      [gymId],
    );
    return payment;
  });
}

export async function revokeGymUserSessions(gymId: number): Promise<void> {
  await execute(
    `UPDATE sessions SET revoked_at = now()
     WHERE revoked_at IS NULL AND user_id IN (SELECT id FROM users WHERE gym_id = $1)`,
    [gymId],
  );
  await execute(
    `UPDATE trusted_devices SET revoked_at = now()
     WHERE revoked_at IS NULL AND user_id IN (SELECT id FROM users WHERE gym_id = $1)`,
    [gymId],
  );
  await execute(
    `UPDATE trusted_devices SET revoked_at = now()
     WHERE revoked_at IS NULL AND user_id IN (SELECT id FROM users WHERE role = 'super_admin')`,
    [],
  );
  await execute(
    `UPDATE login_challenges SET used_at = now()
     WHERE used_at IS NULL AND user_id IN (SELECT id FROM users WHERE gym_id = $1)`,
    [gymId],
  );
}

export async function deleteAdmin(id: number): Promise<AdminRow | undefined> {
  return queryOne<AdminRow>(
    `DELETE FROM users
     WHERE id = $1 AND role = 'admin'
     RETURNING id, email, gym_id, status, must_change_password, last_login_at, created_at, null::text AS gym_name`,
    [id],
  );
}

export async function deleteGym(id: number): Promise<GymRow | undefined> {
  return transaction(async () => {
    // Orden explícito para respetar FKs restrict y evitar huérfanos.
    await execute(
      `DELETE FROM sessions
       WHERE user_id IN (SELECT id FROM users WHERE gym_id = $1)
          OR user_id IN (SELECT id FROM users WHERE member_id IN (SELECT id FROM members WHERE gym_id = $1))`,
      [id],
    );
    await execute(
      `DELETE FROM password_reset_tokens
       WHERE user_id IN (SELECT id FROM users WHERE gym_id = $1)
          OR user_id IN (SELECT id FROM users WHERE member_id IN (SELECT id FROM members WHERE gym_id = $1))`,
      [id],
    );
    await execute('DELETE FROM event_inscriptions WHERE gym_id = $1', [id]);
    await execute('DELETE FROM events WHERE gym_id = $1', [id]);
    await execute('DELETE FROM workout_logs WHERE gym_id = $1', [id]);
    await execute('DELETE FROM routines WHERE gym_id = $1', [id]);
    await execute('DELETE FROM memberships WHERE gym_id = $1', [id]);
    await execute('DELETE FROM subscription_payments WHERE gym_id = $1', [id]);
    // Primero usuarios-socio (FK member_id al par gym_id/member_id), luego el resto.
    await execute("DELETE FROM users WHERE gym_id = $1 AND role = 'member'", [id]);
    await execute('DELETE FROM users WHERE gym_id = $1', [id]);
    await execute('DELETE FROM member_health WHERE member_id IN (SELECT id FROM members WHERE gym_id = $1)', [id]);
    await execute('DELETE FROM members WHERE gym_id = $1', [id]);
    await execute('DELETE FROM plans WHERE gym_id = $1', [id]);
    // audit_logs.gym_id es ON DELETE SET NULL: se conserva historial global.
    return queryOne<GymRow>(
      `DELETE FROM gyms WHERE id = $1
       RETURNING id, name, slug, status, plan, member_portal_enabled,
         monthly_price_cents, paid_until, grace_days,
         contact_name, contact_email, contact_phone, notes, created_at,
         0::int AS active_members, 0::int AS expiring_soon`,
      [id],
    );
  });
}

const DEFAULT_PLANS = [
  { name: 'Pase por día', daysPerWeek: 1, priceCents: 5_000 },
  { name: 'Plan 2 días', daysPerWeek: 2, priceCents: 25_000 },
  { name: 'Plan 3 días', daysPerWeek: 3, priceCents: 30_000 },
  { name: 'Plan 4 días', daysPerWeek: 4, priceCents: 35_000 },
  { name: 'Plan 5 días', daysPerWeek: 5, priceCents: 40_000 },
];

export async function seedGymDefaults(gymId: number): Promise<void> {
  await transaction(async () => {
    for (const plan of DEFAULT_PLANS) {
      await execute(
        `INSERT INTO plans (gym_id, name, days_per_week, price_cents)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (gym_id, days_per_week) DO NOTHING`,
        [gymId, plan.name, plan.daysPerWeek, plan.priceCents],
      );
    }
  });
}
