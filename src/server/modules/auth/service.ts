import { createHash, randomBytes } from 'node:crypto';
import { parseCookie } from 'cookie';
import type { RegisterInput } from '../../../shared/schemas';
import type { AuthUser } from '../../../shared/types';
import { cookieSecure, env } from '../../config/env';
import { sendLoginVerificationEmail, sendPasswordResetEmail } from '../../infra/email';
import { ConflictError, NotFoundError, RateLimitedError, UnauthorizedError, ValidationError } from '../../shared/errors';
import { gymAccessBlockedReason, isoDate } from '../../shared/billing';
import { recordAudit } from '../audit/repository';
import { hashPassword, verifyPassword } from './password';
import {
  completePasswordReset,
  consumeLoginChallenge,
  consumePasswordResetToken,
  createAccountForMember,
  createLoginChallenge,
  createMemberAccount,
  createPasswordResetToken,
  createSession,
  createTrustedDevice,
  findGymPortalBySlug,
  findMemberAccountCandidates,
  findSessionUser,
  findTrustedDevice,
  findLoginChallengeByHash,
  deleteLoginChallenge,
  findUserByEmail,
  findUserById,
  hasRecentPasswordResetToken,
  registerFailedAttempt,
  registerSuccessfulLogin,
  revokeSession,
  touchTrustedDevice,
  type UserRow,
} from './repository';

export const SESSION_COOKIE = 'gym_session';
const SESSION_DURATION_MS = 12 * 60 * 60 * 1000;
const RESET_TOKEN_DURATION_MS = 60 * 60 * 1000;
const RESET_COOLDOWN_SECONDS = 60;
const LOGIN_VERIFICATION_DURATION_MS = 15 * 60 * 1000;
const TRUSTED_DEVICE_DURATION_MS = 365 * 24 * 60 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const LOCK_MINUTES = 15;

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function toAuthUser(row: UserRow): AuthUser {
  return {
    id: row.id,
    email: row.email,
    role: row.role,
    gymId: row.gym_id,
    memberId: row.member_id,
    mustChangePassword: Boolean(row.must_change_password),
    gymName: row.gym_name,
    gymPhone: row.gym_phone,
    gymTheme: row.gym_theme,
    gymAdminName: row.gym_admin_name,
  };
}

function waitSeconds(until: string | Date | null): number {
  if (!until) return 0;
  return Math.max(0, Math.ceil((new Date(until).getTime() - Date.now()) / 1000));
}

function assertGymAccess(row: UserRow): void {
  if (row.role === 'super_admin') return;
  if (!row.gym_id) throw new UnauthorizedError('La cuenta no tiene gimnasio asignado');
  const reason = gymAccessBlockedReason(
    {
      status: row.gym_status ?? 'suspended',
      monthly_price_cents: row.gym_monthly_price_cents ?? 0,
      paid_until: row.gym_paid_until,
      grace_days: row.gym_grace_days ?? 0,
    },
    isoDate(new Date()),
  );
  if (reason) throw new UnauthorizedError(reason);
  if (row.role === 'member' && !row.member_portal_enabled) {
    throw new UnauthorizedError('El portal de socios no está habilitado');
  }
}

export async function login(
  email: string,
  password: string,
  deviceToken?: string,
  userAgent = '',
  origin?: string,
): Promise<{
  token?: string;
  user: AuthUser;
  verificationRequired: boolean;
  verificationHash?: string;
}> {
  const row = await findUserByEmail(email);
  if (!row) throw new UnauthorizedError('Email o contraseña incorrectos');

  const lockedFor = waitSeconds(row.locked_until);
  if (lockedFor > 0) {
    throw new RateLimitedError(`Cuenta bloqueada. Esperá ${lockedFor} segundos.`, lockedFor);
  }

  if (row.status !== 'active') throw new UnauthorizedError('La cuenta está deshabilitada');

  if (!verifyPassword(password, row.password_hash)) {
    const failed = await registerFailedAttempt(row.id, MAX_ATTEMPTS, LOCK_MINUTES);
    const lockSeconds = waitSeconds(failed?.locked_until ?? null);
    if (lockSeconds > 0) {
      throw new RateLimitedError(
        `Demasiados intentos. Esperá ${lockSeconds} segundos antes de volver a intentar.`,
        lockSeconds,
      );
    }
    const remaining = Math.max(0, MAX_ATTEMPTS - (failed?.failed_attempts ?? 0));
    throw new UnauthorizedError(
      remaining > 0
        ? `Email o contraseña incorrectos. Te quedan ${remaining} ${remaining === 1 ? 'intento' : 'intentos'}.`
        : 'Email o contraseña incorrectos',
    );
  }

  assertGymAccess(row);
  await registerSuccessfulLogin(row.id);

  let trusted: { id: number; user_id: number } | undefined;
  try {
    trusted = deviceToken ? await findTrustedDevice(hashToken(deviceToken)) : undefined;
  } catch (error) {
    // Si la migración de dispositivos no se aplicó todavía, no bloqueamos el login.
    if ((error as { code?: string }).code !== '42P01') throw error;
  }

  if (row.role !== 'member' && trusted?.user_id !== row.id) {
    const verifyToken = randomBytes(32).toString('base64url');
    // El link vuelve al dominio desde el que se pidió el ingreso, no a un
    // APP_URL global: así la verificación queda ligada a ese navegador.
    const baseUrl = (origin ?? env.APP_URL).replace(/\/$/, '');
    const verifyUrl = `${baseUrl}/verificar-ingreso?token=${encodeURIComponent(verifyToken)}`;
    const delivery = await sendLoginVerificationEmail(row.email, verifyUrl, userAgent);
    if (!delivery.ok) {
      // Si el correo no se puede enviar, no bloqueamos el acceso: dejamos entrar y auditamos.
      await recordAudit({
        actorId: null,
        gymId: row.gym_id,
        action: 'auth.login_verification_delivery_failed',
        entityType: 'user',
        entityId: row.id,
        metadata: { reason: delivery.reason },
      });
    } else {
      try {
        await createLoginChallenge(row.id, hashToken(verifyToken), new Date(Date.now() + LOGIN_VERIFICATION_DURATION_MS));
      } catch (error) {
        // Migración pendiente: no bloquear acceso de admin.
        if ((error as { code?: string }).code !== '42P01') throw error;
        await recordAudit({
          actorId: null,
          gymId: row.gym_id,
          action: 'auth.login_verification_delivery_failed',
          entityType: 'user',
          entityId: row.id,
          metadata: { reason: 'migration_missing' },
        });
        trusted = undefined;
        // cae al login normal
        const tokenFallback = randomBytes(32).toString('base64url');
        await createSession(row.id, hashToken(tokenFallback), new Date(Date.now() + SESSION_DURATION_MS));
        return { token: tokenFallback, user: toAuthUser(row), verificationRequired: false };
      }
      await recordAudit({
        actorId: row.id,
        gymId: row.gym_id,
        action: 'auth.login_verification_required',
        entityType: 'user',
        entityId: row.id,
      });
      return {
        user: toAuthUser(row),
        verificationRequired: true,
        verificationHash: hashToken(verifyToken),
      };
    }
  }

  if (trusted) {
    try { await touchTrustedDevice(trusted.id); } catch (error) {
      if ((error as { code?: string }).code !== '42P01') throw error;
    }
  }
  const token = randomBytes(32).toString('base64url');
  await createSession(row.id, hashToken(token), new Date(Date.now() + SESSION_DURATION_MS));

  return { token, user: toAuthUser(row), verificationRequired: false };
}

/**
 * Confirma el desafío desde el enlace del correo. No crea sesión acá: la sesión
 * y el dispositivo confiable se entregan al navegador que pidió el login, que
 * está esperando este momento (puede ser distinto de donde se abrió el correo).
 */
export async function verifyLogin(token: string): Promise<{ ok: true }> {
  let userId: number | undefined;
  try {
    userId = await consumeLoginChallenge(hashToken(token));
  } catch (error) {
    if ((error as { code?: string }).code === '42P01') {
      throw new ValidationError('La verificación no está disponible en este servidor. Iniciá sesión de nuevo.');
    }
    throw error;
  }
  if (!userId) {
    throw new ValidationError('El enlace no es válido, ya se usó o venció. Pedí un nuevo ingreso y usá el último correo.');
  }
  const row = await findUserById(userId);
  if (!row || row.status !== 'active') throw new ValidationError('La cuenta está deshabilitada.');
  assertGymAccess(row);
  await recordAudit({
    actorId: row.id,
    gymId: row.gym_id,
    action: 'auth.login_verified',
    entityType: 'user',
    entityId: row.id,
  });
  return { ok: true };
}

/** Completado en el navegador que pidió el login, una vez confirmado por email. */
export async function completePendingLogin(
  pendingHash: string,
  userAgent: string,
): Promise<{ token: string; deviceToken: string; user: AuthUser } | undefined> {
  let challenge: Awaited<ReturnType<typeof findLoginChallengeByHash>>;
  try {
    challenge = await findLoginChallengeByHash(pendingHash);
  } catch (error) {
    if ((error as { code?: string }).code === '42P01') return undefined;
    throw error;
  }
  if (!challenge?.used_at) return undefined;

  // Confirmado recientemente: evita que un desafío viejo habilite otra sesión.
  const confirmedAt = new Date(challenge.used_at).getTime();
  if (!Number.isFinite(confirmedAt) || Date.now() - confirmedAt > LOGIN_VERIFICATION_DURATION_MS) {
    return undefined;
  }

  const row = await findUserById(challenge.user_id);
  if (!row || row.status !== 'active') return undefined;
  assertGymAccess(row);

  const deviceToken = randomBytes(32).toString('base64url');
  const sessionToken = randomBytes(32).toString('base64url');
  try {
    await createTrustedDevice(
      row.id,
      hashToken(deviceToken),
      userAgent,
      new Date(Date.now() + TRUSTED_DEVICE_DURATION_MS),
    );
  } catch (error) {
    // Si falta la migración, completamos el ingreso igual (sin recordar dispositivo).
    if ((error as { code?: string }).code !== '42P01') throw error;
  }
  await createSession(row.id, hashToken(sessionToken), new Date(Date.now() + SESSION_DURATION_MS));
  await deleteLoginChallenge(pendingHash);
  return { token: sessionToken, deviceToken, user: toAuthUser(row) };
}

export async function authenticate(token: string): Promise<AuthUser | null> {
  const row = await findSessionUser(hashToken(token));
  if (!row || row.status !== 'active') return null;
  if (row.role === 'super_admin') return toAuthUser(row);
  if (!row.gym_id) return null;
  const reason = gymAccessBlockedReason(
    {
      status: row.gym_status ?? 'suspended',
      monthly_price_cents: row.gym_monthly_price_cents ?? 0,
      paid_until: row.gym_paid_until,
      grace_days: row.gym_grace_days ?? 0,
    },
    isoDate(new Date()),
  );
  if (reason) return null;
  if (row.role === 'member' && !row.member_portal_enabled) return null;
  return toAuthUser(row);
}

export async function logout(token: string): Promise<void> {
  await revokeSession(hashToken(token));
}

export async function registerMember(input: RegisterInput): Promise<void> {
  const gym = await findGymPortalBySlug(input.gymSlug);
  if (!gym) throw new NotFoundError('Gimnasio no encontrado');
  const reason = gymAccessBlockedReason(
    { status: gym.status, monthly_price_cents: gym.monthly_price_cents, paid_until: gym.paid_until, grace_days: gym.grace_days },
    isoDate(new Date()),
  );
  if (reason) throw new UnauthorizedError(reason);
  if (!gym.member_portal_enabled || !gym.member_portal_password_hash) {
    throw new ConflictError('El alta de socios no está habilitada');
  }
  if (!verifyPassword(input.portalPassword, gym.member_portal_password_hash)) {
    throw new UnauthorizedError('La contraseña del gimnasio es incorrecta');
  }
  if (await findUserByEmail(input.email)) {
    throw new ConflictError('Ese email ya está registrado');
  }

  const candidates = await findMemberAccountCandidates(gym.id, input.email, input.dni);
  if (candidates.length > 1) {
    throw new ConflictError(
      'Hay más de un socio con esos datos. Pedile al gimnasio que revise tu ficha.',
    );
  }
  if (candidates[0]?.has_account) {
    throw new ConflictError(
      'Ese socio ya tiene una cuenta. Ingresá con tu contraseña o recuperala.',
    );
  }

  try {
    if (candidates.length === 1) {
      // El gimnasio ya cargó al socio: se vincula la cuenta sin duplicarlo.
      await createAccountForMember(gym.id, candidates[0].id, input.email, hashPassword(input.password));
    } else {
      await createMemberAccount(gym.id, input, hashPassword(input.password));
    }
  } catch (error) {
    // Violación de un índice único (email o vínculo simultáneo).
    if ((error as { code?: string }).code === '23505') {
      throw new ConflictError('Ese email ya está registrado');
    }
    throw error;
  }
}

/** Responde siempre igual para no revelar si el email existe. */
export async function requestPasswordReset(email: string): Promise<void> {
  const row = await findUserByEmail(email);
  if (!row || row.status !== 'active') return;

  // Cooldown por cuenta: evita que un tercero bombarde con correos a un socio.
  if (await hasRecentPasswordResetToken(row.id, RESET_COOLDOWN_SECONDS)) return;

  const token = randomBytes(32).toString('base64url');
  await createPasswordResetToken(
    row.id,
    hashToken(token),
    new Date(Date.now() + RESET_TOKEN_DURATION_MS),
  );

  const resetUrl = `${env.APP_URL.replace(/\/$/, '')}/restablecer-contrasena?token=${encodeURIComponent(token)}`;
  const delivery = await sendPasswordResetEmail(
    row.email,
    resetUrl,
    row.gym_name ?? env.GYM_NAME,
  );

  // En desarrollo sin proveedor el envío se omite a propósito; no es un fallo
  // que deba quedar en auditoría. En producción las variables son obligatorias.
  if (!delivery.ok && delivery.reason !== 'not_configured') {
    await recordAudit({
      actorId: null,
      gymId: row.gym_id,
      action: 'password.reset_delivery_failed',
      entityType: 'user',
      entityId: row.id,
      metadata: { reason: delivery.reason },
    });
    return;
  }

  await recordAudit({
    actorId: null,
    gymId: row.gym_id,
    action: 'password.reset_requested',
    entityType: 'user',
    entityId: row.id,
  });
}

export async function confirmPasswordReset(token: string, password: string): Promise<void> {
  const userId = await consumePasswordResetToken(hashToken(token));
  if (!userId) throw new ValidationError('El enlace no es válido o venció. Pedí uno nuevo.');

  const user = await findUserById(userId);
  if (!user || user.status !== 'active') {
    throw new ValidationError('La cuenta está deshabilitada. Contactá al gimnasio.');
  }

  await completePasswordReset(userId, hashPassword(password));
  await recordAudit({
    actorId: userId,
    gymId: user.gym_id,
    action: 'password.reset_completed',
    entityType: 'user',
    entityId: userId,
  });
}

export async function changePassword(
  actorId: number,
  currentPassword: string,
  newPassword: string,
): Promise<void> {
  const user = await findUserById(actorId);
  if (!user || !verifyPassword(currentPassword, user.password_hash)) {
    throw new UnauthorizedError('La contraseña actual es incorrecta');
  }

  await completePasswordReset(actorId, hashPassword(newPassword));
}

export function readSessionCookie(header: string | undefined): string | undefined {
  if (!header) return undefined;
  return parseCookie(header)[SESSION_COOKIE];
}

export function deviceCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: cookieSecure,
    path: '/',
    maxAge: TRUSTED_DEVICE_DURATION_MS,
  };
}

export function pendingCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: cookieSecure,
    path: '/',
    maxAge: LOGIN_VERIFICATION_DURATION_MS,
  };
}

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: cookieSecure,
    path: '/',
    maxAge: SESSION_DURATION_MS,
  };
}
