import { timingSafeEqual } from 'node:crypto';
import type { Request, Response } from 'express';
import { env, isProduction } from '../../config/env';
import { AppError, UnauthorizedError } from '../../shared/errors';
import { runMembershipReminders } from './service';
import { runGymBilling } from '../billing/service';

function tokenMatches(authorization: string | undefined): boolean {
  const expected = env.CRON_SECRET;
  if (!expected || !authorization?.startsWith('Bearer ')) return false;

  const provided = authorization.slice('Bearer '.length).trim();
  if (!provided) return false;

  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * GET /api/cron/reminders — lo dispara el cron de Vercel. Sin sesión ni CSRF,
 * autenticado con `CRON_SECRET`. En producción, si el secreto no está
 * configurado, preferimos fallar cerrado antes que dejar el cron abierto.
 */
export async function runReminders(request: Request, response: Response): Promise<void> {
  if (!env.CRON_SECRET) {
    if (isProduction) {
      throw new AppError(
        503,
        'CRON_NOT_CONFIGURED',
        'Falta CRON_SECRET: el cron de recordatorios está deshabilitado',
      );
    }
  } else if (!tokenMatches(request.headers.authorization)) {
    throw new UnauthorizedError('Cron no autorizado');
  }

  const [members, billing] = await Promise.all([runMembershipReminders(), runGymBilling()]);
  response.json({ ok: true, members, billing });
}
