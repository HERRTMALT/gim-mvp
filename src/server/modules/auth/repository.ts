import type { RegisterInput } from '../../../shared/schemas';
import type { Role, ThemeAccent } from '../../../shared/types';
import { execute, queryAll, queryOne, transaction } from '../../infra/db';
import { getDefaultGymId } from '../../infra/db/tenant';

export type UserRow = {
  id: number;
  gym_id: number | null;
  email: string;
  password_hash: string;
  role: Role;
  member_id: number | null;
  status: 'active' | 'disabled';
  must_change_password: boolean;
  failed_attempts: number;
  locked_until: string | Date | null;
  last_login_at: string | Date | null;
  gym_name: string | null;
  gym_phone: string | null;
  gym_theme: ThemeAccent | null;
  gym_admin_name: string | null;
  gym_status: 'trial' | 'active' | 'suspended' | null;
  gym_plan: 'basic' | 'premium' | null;
  member_portal_enabled: boolean | null;
  gym_monthly_price_cents: number | null;
  gym_paid_until: string | Date | null;
  gym_grace_days: number | null;
};

export type GymPortalRow = {
  id: number;
  status: 'trial' | 'active' | 'suspended';
  plan: 'basic' | 'premium';
  member_portal_enabled: boolean;
  member_portal_password_hash: string;
  monthly_price_cents: number;
  paid_until: string | Date | null;
  grace_days: number;
};

const USER_SELECT = `
  SELECT u.*, g.name AS gym_name, g.contact_phone AS gym_phone,
         g.theme_accent AS gym_theme, g.admin_display_name AS gym_admin_name,
         g.status AS gym_status, g.plan AS gym_plan, g.member_portal_enabled,
         g.monthly_price_cents AS gym_monthly_price_cents,
         g.paid_until AS gym_paid_until, g.grace_days AS gym_grace_days
  FROM users u
  LEFT JOIN gyms g ON g.id = u.gym_id`;

export function findUserByEmail(email: string): Promise<UserRow | undefined> {
  return queryOne<UserRow>(`${USER_SELECT} WHERE lower(u.email) = lower($1)`, [email]);
}

export function findSessionUser(tokenHash: string): Promise<UserRow | undefined> {
  return queryOne<UserRow>(
    `SELECT u.*, g.name AS gym_name, g.contact_phone AS gym_phone,
            g.theme_accent AS gym_theme, g.admin_display_name AS gym_admin_name,
            g.status AS gym_status, g.plan AS gym_plan, g.member_portal_enabled,
            g.monthly_price_cents AS gym_monthly_price_cents,
            g.paid_until AS gym_paid_until, g.grace_days AS gym_grace_days
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     LEFT JOIN gyms g ON g.id = u.gym_id
     WHERE s.token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > now()`,
    [tokenHash],
  );
}

export async function createSession(
  userId: number,
  tokenHash: string,
  expiresAt: Date,
): Promise<void> {
  await execute('INSERT INTO sessions (user_id, token_hash, expires_at) VALUES ($1, $2, $3)', [
    userId,
    tokenHash,
    expiresAt,
  ]);
}

export async function revokeSession(tokenHash: string): Promise<void> {
  await execute('UPDATE sessions SET revoked_at = now() WHERE token_hash = $1 AND revoked_at IS NULL', [
    tokenHash,
  ]);
}

export async function registerSuccessfulLogin(userId: number): Promise<void> {
  await execute(
    'UPDATE users SET failed_attempts = 0, locked_until = null, last_login_at = now() WHERE id = $1',
    [userId],
  );
}

export function registerFailedAttempt(
  userId: number,
  maxAttempts: number,
  lockMinutes: number,
): Promise<{ failed_attempts: number; locked_until: string | Date | null } | undefined> {
  return queryOne(
    `UPDATE users
     SET failed_attempts = failed_attempts + 1,
         locked_until = CASE
           WHEN failed_attempts + 1 >= $2 THEN now() + ($3 * interval '1 minute')
           ELSE locked_until
         END
     WHERE id = $1
     RETURNING failed_attempts, locked_until`,
    [userId, maxAttempts, lockMinutes],
  );
}

export function findGymPortalBySlug(slug: string): Promise<GymPortalRow | undefined> {
  return queryOne<GymPortalRow>(
    `SELECT id, status, plan, member_portal_enabled, member_portal_password_hash,
            monthly_price_cents, paid_until, grace_days
     FROM gyms WHERE lower(slug) = lower($1)`,
    [slug],
  );
}

export async function createMemberAccount(
  gymId: number,
  input: RegisterInput,
  passwordHash: string,
): Promise<number> {
  return transaction(async () => {
    const member = await queryOne<{ id: number }>(
      `INSERT INTO members (gym_id, first_name, last_name, email, dni, phone)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id`,
      [gymId, input.firstName, input.lastName, input.email, input.dni, input.phone],
    );

    await queryOne(
      `INSERT INTO users (gym_id, email, password_hash, role, member_id, status, must_change_password)
       VALUES ($1, $2, $3, 'member', $4, 'active', false)
       RETURNING id`,
      [gymId, input.email, passwordHash, member!.id],
    );

    return member!.id;
  });
}

/**
 * Socios del gimnasio que coinciden por email o DNI, con o sin cuenta.
 * Se limita a 2 filas: alcanza para detectar datos ambiguos sin traer de más.
 */
export function findMemberAccountCandidates(
  gymId: number,
  email: string,
  dni: string,
): Promise<Array<{ id: number; has_account: boolean }>> {
  return queryAll<{ id: number; has_account: boolean }>(
    `SELECT m.id,
            EXISTS (
              SELECT 1 FROM users u WHERE u.gym_id = m.gym_id AND u.member_id = m.id
            ) AS has_account
     FROM members m
     WHERE m.gym_id = $1
       AND (
         (m.email <> '' AND lower(m.email) = lower($2))
         OR ($3 <> '' AND m.dni = $3)
       )
     LIMIT 2`,
    [gymId, email, dni],
  );
}

export async function createAccountForMember(
  gymId: number,
  memberId: number,
  email: string,
  passwordHash: string,
): Promise<void> {
  await execute(
    `INSERT INTO users (gym_id, email, password_hash, role, member_id, status, must_change_password)
     VALUES ($1, $2, $3, 'member', $4, 'active', false)`,
    [gymId, email, passwordHash, memberId],
  );
}

export function findUserById(id: number): Promise<UserRow | undefined> {
  return queryOne<UserRow>(
    `SELECT u.*, g.name AS gym_name, g.contact_phone AS gym_phone,
            g.theme_accent AS gym_theme, g.admin_display_name AS gym_admin_name,
            g.status AS gym_status, g.plan AS gym_plan, g.member_portal_enabled,
            g.monthly_price_cents AS gym_monthly_price_cents,
            g.paid_until AS gym_paid_until, g.grace_days AS gym_grace_days
     FROM users u
     LEFT JOIN gyms g ON g.id = u.gym_id
     WHERE u.id = $1`,
    [id],
  );
}

export async function createPasswordResetToken(
  userId: number,
  tokenHash: string,
  expiresAt: Date,
): Promise<void> {
  await transaction(async () => {
    // Un token nuevo invalida los anteriores sin usar.
    await execute(
      'UPDATE password_reset_tokens SET used_at = now() WHERE user_id = $1 AND used_at IS NULL',
      [userId],
    );
    await execute(
      'INSERT INTO password_reset_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3)',
      [userId, tokenHash, expiresAt],
    );
  });
}

/** Evita reenviar correos de reseteo a la misma cuenta en rápida sucesión. */
export function hasRecentPasswordResetToken(
  userId: number,
  seconds: number,
): Promise<boolean> {
  return queryOne<{ recent: boolean }>(
    `SELECT EXISTS (
       SELECT 1 FROM password_reset_tokens
       WHERE user_id = $1 AND used_at IS NULL
         AND created_at > now() - ($2 * interval '1 second')
     ) AS recent`,
    [userId, seconds],
  ).then((row) => Boolean(row?.recent));
}

/** Marca el token como usado de forma atómica y devuelve el usuario. */
export async function consumePasswordResetToken(tokenHash: string): Promise<number | undefined> {
  const row = await queryOne<{ user_id: number }>(
    `UPDATE password_reset_tokens
     SET used_at = now()
     WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now()
     RETURNING user_id`,
    [tokenHash],
  );
  return row?.user_id;
}

export async function updateUserPassword(userId: number, passwordHash: string): Promise<void> {
  await execute(
    `UPDATE users
     SET password_hash = $2, must_change_password = false,
         failed_attempts = 0, locked_until = null
     WHERE id = $1`,
    [userId, passwordHash],
  );
}

/** Corta sesiones, dispositivos confiables y desafíos pendientes del usuario. */
export async function revokeUserDevices(userId: number): Promise<void> {
  await execute(
    'UPDATE trusted_devices SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL',
    [userId],
  );
  await execute(
    'UPDATE login_challenges SET used_at = now() WHERE user_id = $1 AND used_at IS NULL',
    [userId],
  );
}

export async function revokeUserSessions(userId: number): Promise<void> {
  await execute(
    'UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL',
    [userId],
  );
  await revokeUserDevices(userId);
}

export async function completePasswordReset(
  userId: number,
  passwordHash: string,
): Promise<void> {
  await transaction(async () => {
    await updateUserPassword(userId, passwordHash);
    await revokeUserSessions(userId);
  });
}

export type GymUserRow = {
  id: number;
  member_id: number;
  email: string;
  status: 'active' | 'disabled';
  must_change_password: boolean;
  last_login_at: string | Date | null;
  created_at: string | Date;
  first_name: string;
  last_name: string;
};

export async function listGymMemberUsers(
  limit: number,
  offset: number,
): Promise<{ items: GymUserRow[]; total: number }> {
  const gymId = await getDefaultGymId();
  const totalRow = await queryOne<{ total: number }>(
    `SELECT COUNT(*)::int AS total
     FROM users u
     JOIN members m ON m.id = u.member_id AND m.gym_id = u.gym_id
     WHERE u.gym_id = $1 AND u.role = 'member'`,
    [gymId],
  );
  const items = await queryAll<GymUserRow>(
    `SELECT u.id, u.member_id, u.email, u.status, u.must_change_password,
            u.last_login_at, u.created_at, m.first_name, m.last_name
     FROM users u
     JOIN members m ON m.id = u.member_id AND m.gym_id = u.gym_id
     WHERE u.gym_id = $1 AND u.role = 'member'
     ORDER BY lower(m.last_name), lower(m.first_name)
     LIMIT $2 OFFSET $3`,
    [gymId, limit, offset],
  );
  return { items, total: totalRow?.total ?? 0 };
}

export async function findGymMemberUser(id: number): Promise<GymUserRow | undefined> {
  const gymId = await getDefaultGymId();
  return queryOne<GymUserRow>(
    `SELECT u.id, u.member_id, u.email, u.status, u.must_change_password,
            u.last_login_at, u.created_at, m.first_name, m.last_name
     FROM users u
     JOIN members m ON m.id = u.member_id AND m.gym_id = u.gym_id
     WHERE u.id = $1 AND u.gym_id = $2 AND u.role = 'member'`,
    [id, gymId],
  );
}

export async function setUserStatus(id: number, status: 'active' | 'disabled'): Promise<void> {
  await execute('UPDATE users SET status = $2 WHERE id = $1', [id, status]);
}

export async function setMustChangePassword(id: number, value: boolean): Promise<void> {
  await execute('UPDATE users SET must_change_password = $2 WHERE id = $1', [id, value]);
}

/**
 * Reset hecha por el gym-admin: define una contraseña temporal, obliga el
 * cambio y corta las sesiones abiertas. No registra la contraseña.
 */
export async function resetUserPasswordByAdmin(
  userId: number,
  passwordHash: string,
): Promise<void> {
  await transaction(async () => {
    await execute(
      `UPDATE users
       SET password_hash = $2, must_change_password = true,
           failed_attempts = 0, locked_until = null
       WHERE id = $1`,
      [userId, passwordHash],
    );
    await execute(
      'UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL',
      [userId],
    );
    await revokeUserDevices(userId);
  });
}


export async function findTrustedDevice(tokenHash: string): Promise<{ id: number; user_id: number } | undefined> {
  return queryOne<{ id: number; user_id: number }>(
    `SELECT id, user_id FROM trusted_devices
     WHERE token_hash = $1 AND revoked_at IS NULL`,
    [tokenHash],
  );
}

export async function touchTrustedDevice(id: number): Promise<void> {
  await execute('UPDATE trusted_devices SET last_seen_at = now() WHERE id = $1', [id]);
}

export async function createTrustedDevice(
  userId: number,
  tokenHash: string,
  userAgent: string,
  expiresAt: Date,
): Promise<void> {
  await execute(
    `INSERT INTO trusted_devices (user_id, token_hash, user_agent, expires_at)
     VALUES ($1, $2, $3, $4)`,
    [userId, tokenHash, userAgent.slice(0, 500), expiresAt],
  );
}

export async function createLoginChallenge(
  userId: number,
  tokenHash: string,
  expiresAt: Date,
): Promise<void> {
  await transaction(async () => {
    await execute(
      "UPDATE login_challenges SET used_at = now() WHERE user_id = $1 AND used_at IS NULL",
      [userId],
    );
    await execute(
      `INSERT INTO login_challenges (user_id, token_hash, expires_at) VALUES ($1, $2, $3)`,
      [userId, tokenHash, expiresAt],
    );
  });
}

export async function consumeLoginChallenge(tokenHash: string): Promise<number | undefined> {
  return transaction(async () => {
    // Limpia desafíos vencidos/usados viejos para no acumular basura.
    // Conserva los desafíos confirmados hace poco: el navegador que espera los necesita.
    await execute("DELETE FROM login_challenges WHERE expires_at < now() - interval '1 day' OR used_at < now() - interval '15 minutes'");
    const row = await queryOne<{ user_id: number }>(
      `UPDATE login_challenges
       SET used_at = now()
       WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now()
       RETURNING user_id`,
      [tokenHash],
    );
    return row?.user_id;
  });
}

/** Consulta el desafío por hash sin consumirlo (para el navegador que espera). */
export function findLoginChallengeByHash(tokenHash: string): Promise<{
  user_id: number;
  used_at: string | Date | null;
  expires_at: string | Date;
} | undefined> {
  return queryOne(
    'SELECT user_id, used_at, expires_at FROM login_challenges WHERE token_hash = $1',
    [tokenHash],
  );
}

/** Evita que un desafío ya confirmado se complete dos veces. */
export async function deleteLoginChallenge(tokenHash: string): Promise<void> {
  await execute('DELETE FROM login_challenges WHERE token_hash = $1', [tokenHash]);
}
