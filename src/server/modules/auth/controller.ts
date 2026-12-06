import type { Request, Response } from 'express';
import { env } from '../../config/env';
import { UnauthorizedError } from '../../shared/errors';
import { parseBody } from '../../shared/validation';
import { loginSchema } from '../../../shared/schemas';
import {
  SESSION_COOKIE,
  createSessionValue,
  sessionCookieOptions,
  verifyOwnerPassword,
} from './service';

export function login(request: Request, response: Response): void {
  const { password } = parseBody(loginSchema, request.body);

  if (!verifyOwnerPassword(password)) {
    throw new UnauthorizedError('Contraseña incorrecta');
  }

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
