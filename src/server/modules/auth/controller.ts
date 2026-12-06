import type { Request, Response } from 'express';
import { env } from '../../config/env';
import { RateLimitedError, UnauthorizedError } from '../../shared/errors';
import { parseBody } from '../../shared/validation';
import { loginSchema } from '../../../shared/schemas';
import {
  SESSION_COOKIE,
  createSessionValue,
  loginThrottle,
  sessionCookieOptions,
  verifyOwnerPassword,
} from './service';

function clientKey(request: Request): string {
  return request.ip ?? 'desconocido';
}

function failWithWait(response: Response, waitMs: number): never {
  const retryAfterSeconds = Math.max(1, Math.ceil(waitMs / 1000));
  response.setHeader('Retry-After', String(retryAfterSeconds));
  throw new RateLimitedError(
    `Demasiados intentos fallidos. Esperá ${retryAfterSeconds} segundos antes de volver a intentar.`,
    retryAfterSeconds,
  );
}

export function login(request: Request, response: Response): void {
  const key = clientKey(request);
  const pendingWaitMs = loginThrottle.waitMs(key);
  if (pendingWaitMs > 0) failWithWait(response, pendingWaitMs);

  const { password } = parseBody(loginSchema, request.body);

  if (!verifyOwnerPassword(password)) {
    const waitMs = loginThrottle.registerFailure(key);
    if (waitMs > 0) failWithWait(response, waitMs);
    const remaining = loginThrottle.attemptsRemaining(key);
    throw new UnauthorizedError(
      remaining > 0
        ? `Contraseña incorrecta. Te quedan ${remaining} ${remaining === 1 ? 'intento' : 'intentos'}.`
        : 'Contraseña incorrecta',
    );
  }

  loginThrottle.clear(key);
  response.cookie(SESSION_COOKIE, createSessionValue(), sessionCookieOptions());
  response.json({ ok: true });
}

export function logout(_request: Request, response: Response): void {
  response.clearCookie(SESSION_COOKIE, { path: '/' });
  response.json({ ok: true });
}

export function me(_request: Request, response: Response): void {
  response.json({
    authenticated: true,
    gymName: env.GYM_NAME,
    gymPhone: env.GYM_PHONE,
  });
}
