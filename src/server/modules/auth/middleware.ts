import type { NextFunction, Request, Response } from 'express';
import { allowedOrigins } from '../../config/env';
import { AppError, UnauthorizedError } from '../../shared/errors';
import { readSessionFromCookie } from './service';

export function requireAuth(request: Request, _response: Response, next: NextFunction): void {
  if (!readSessionFromCookie(request.headers.cookie)) {
    next(new UnauthorizedError());
    return;
  }
  next();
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
