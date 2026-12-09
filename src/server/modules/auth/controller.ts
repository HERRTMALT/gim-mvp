import type { Request, Response } from 'express';
import {
  changePasswordSchema,
  passwordResetConfirmSchema,
  passwordResetRequestSchema,
  registerSchema,
  loginSchema,
} from '../../../shared/schemas';
import { env } from '../../config/env';
import { parseBody } from '../../shared/validation';
import {
  changePassword,
  confirmPasswordReset,
  login as loginUser,
  logout as logoutUser,
  readSessionCookie,
  requestPasswordReset,
  SESSION_COOKIE,
  sessionCookieOptions,
  registerMember,
} from './service';

export async function login(request: Request, response: Response): Promise<void> {
  const { email, password } = parseBody(loginSchema, request.body);
  const { token } = await loginUser(email, password);
  response.cookie(SESSION_COOKIE, token, sessionCookieOptions());
  response.json({ ok: true });
}

export async function register(request: Request, response: Response): Promise<void> {
  const input = parseBody(registerSchema, request.body);
  await registerMember(input);
  response.status(201).json({ ok: true });
}

export async function logout(request: Request, response: Response): Promise<void> {
  const token = readSessionCookie(request.headers.cookie);
  if (token) await logoutUser(token);
  response.clearCookie(SESSION_COOKIE, { path: '/' });
  response.json({ ok: true });
}

export function me(request: Request, response: Response): void {
  const actor = request.actor!;
  response.json({
    authenticated: true,
    user: actor,
    gymName: actor.gymName ?? env.GYM_NAME,
    gymPhone: actor.gymPhone ?? env.GYM_PHONE,
    gymTheme: actor.gymTheme ?? 'emerald',
    gymAdminName: actor.gymAdminName ?? '',
  });
}

export async function requestPasswordResetHandler(
  request: Request,
  response: Response,
): Promise<void> {
  const input = parseBody(passwordResetRequestSchema, request.body);
  await requestPasswordReset(input.email);
  response.json({ ok: true });
}

export async function confirmPasswordResetHandler(
  request: Request,
  response: Response,
): Promise<void> {
  const input = parseBody(passwordResetConfirmSchema, request.body);
  await confirmPasswordReset(input.token, input.password);
  response.json({ ok: true });
}

export async function changePasswordHandler(
  request: Request,
  response: Response,
): Promise<void> {
  const input = parseBody(changePasswordSchema, request.body);
  await changePassword(request.actor!.id, input.currentPassword, input.newPassword);
  // El cambio revoca todas las sesiones, incluida la actual.
  response.clearCookie(SESSION_COOKIE, { path: '/' });
  response.json({ ok: true });
}
