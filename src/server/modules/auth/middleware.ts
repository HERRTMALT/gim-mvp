import type { NextFunction, Request, Response } from 'express';
import type { AuthUser, Role } from '../../../shared/types';
import { allowedOrigins } from '../../config/env';
import { runWithTenant } from '../../infra/db/tenant';
import { AppError, ForbiddenError, UnauthorizedError } from '../../shared/errors';
import { authenticate, readSessionCookie } from './service';

declare global {
  namespace Express {
    interface Request {
      actor?: AuthUser;
    }
  }
}

export async function requireAuth(
  request: Request,
  _response: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const token = readSessionCookie(request.headers.cookie);
    const actor = token ? await authenticate(token) : null;
    if (!actor) {
      next(new UnauthorizedError());
      return;
    }

    request.actor = actor;
    // El gimnasio del actor queda disponible para todos los repositorios del
    // request. El super_admin no tiene gimnasio y no entra a rutas de datos.
    if (actor.gymId === null) {
      next();
      return;
    }
    runWithTenant(actor.gymId, () => next());
  } catch (error) {
    next(error);
  }
}

/** Bloquea todo salvo /api/auth mientras haya un cambio de contraseña pendiente. */
export function requirePasswordChanged(
  request: Request,
  _response: Response,
  next: NextFunction,
): void {
  if (request.actor?.mustChangePassword) {
    next(
      new AppError(
        403,
        'PASSWORD_CHANGE_REQUIRED',
        'Tenés que cambiar tu contraseña antes de continuar',
      ),
    );
    return;
  }
  next();
}

export function requireRole(...roles: Role[]) {
  return (request: Request, _response: Response, next: NextFunction): void => {
    if (!request.actor) {
      next(new UnauthorizedError());
      return;
    }
    if (!roles.includes(request.actor.role)) {
      next(new ForbiddenError());
      return;
    }
    next();
  };
}

function isAllowedOrigin(request: Request, origin: string): boolean {
  if (allowedOrigins.has(origin)) return true;

  // Permite el mismo origen real de la request (útil cuando se accede por
  // otra URL/host, por ejemplo Vercel preview, IP local o un dominio nuevo).
  try {
    const parsed = new URL(origin);
    const forwardedProto = request.headers['x-forwarded-proto'];
    const proto = (Array.isArray(forwardedProto) ? forwardedProto[0] : forwardedProto)
      ?.split(',')[0]
      ?.trim()
      || request.protocol;
    const forwardedHost = request.headers['x-forwarded-host'];
    const host = (Array.isArray(forwardedHost) ? forwardedHost[0] : forwardedHost)
      ?.split(',')[0]
      ?.trim()
      || request.headers.host;
    if (!host) return false;
    return parsed.host === host && parsed.protocol === `${proto}:`;
  } catch {
    return false;
  }
}

export function requireSameOrigin(request: Request, _response: Response, next: NextFunction): void {
  if (['GET', 'HEAD', 'OPTIONS'].includes(request.method)) {
    next();
    return;
  }

  const origin = request.headers.origin;
  const fetchSite = request.headers['sec-fetch-site'];

  if (fetchSite === 'cross-site') {
    next(new AppError(403, 'CSRF', 'Origen no permitido'));
    return;
  }

  if (origin && !isAllowedOrigin(request, origin)) {
    next(new AppError(403, 'CSRF', 'Origen no permitido'));
    return;
  }

  next();
}
