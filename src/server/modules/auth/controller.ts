import type { Request, Response } from 'express';
import {
  changePasswordSchema,
  passwordResetConfirmSchema,
  passwordResetRequestSchema,
  registerSchema,
  loginSchema,
  loginVerifySchema,
} from '../../../shared/schemas';
import { env } from '../../config/env';
import { DEVICE_COOKIE, PENDING_COOKIE, readDeviceCookie, readPendingCookie } from './device-cookie';
import { parseBody } from '../../shared/validation';
import {
  changePassword,
  completePendingLogin,
  confirmPasswordReset,
  deviceCookieOptions,
  login as loginUser,
  logout as logoutUser,
  pendingCookieOptions,
  readSessionCookie,
  requestPasswordReset,
  SESSION_COOKIE,
  sessionCookieOptions,
  registerMember,
  verifyLogin,
} from './service';

/** Origen real de la request, para que el correo vuelva al mismo dominio. */
function requestOrigin(request: Request): string {
  const forwardedHost = request.headers['x-forwarded-host'];
  const host = (Array.isArray(forwardedHost) ? forwardedHost[0] : forwardedHost)
    ?.split(',')[0]
    ?.trim() || request.headers.host;
  const forwardedProto = request.headers['x-forwarded-proto'];
  const proto = (Array.isArray(forwardedProto) ? forwardedProto[0] : forwardedProto)
    ?.split(',')[0]
    ?.trim() || request.protocol;
  if (!host || !/^https?:$/.test(proto) || !/^[\w.-]+(?::\d+)?$/.test(host)) {
    return env.APP_URL;
  }
  return `${proto}://${host}`;
}

export async function login(request: Request, response: Response): Promise<void> {
  const { email, password } = parseBody(loginSchema, request.body);
  const deviceToken = readDeviceCookie(request.headers.cookie);
  const userAgent = String(request.headers['user-agent'] ?? '');
  const { token, verificationRequired, verificationHash } = await loginUser(
    email,
    password,
    deviceToken,
    userAgent,
    requestOrigin(request),
  );
  if (verificationRequired || !token) {
    if (verificationHash) {
      // Marca el navegador que pidió el login; acá se entregará la sesión cuando
      // el correo sea confirmado, aunque el link se abra en otro navegador.
      response.cookie(PENDING_COOKIE, verificationHash, pendingCookieOptions());
    }
    response.json({ ok: true, verificationRequired: true });
    return;
  }
  response.cookie(SESSION_COOKIE, token, sessionCookieOptions());
  response.json({ ok: true });
}

export async function verifyLoginHandler(request: Request, response: Response): Promise<void> {
  const { token } = parseBody(loginVerifySchema, request.body);
  await verifyLogin(token);
  // No se emite sesión acá: el navegador que pidió el login la reclama luego.
  response.json({ ok: true });
}

export async function pendingLoginHandler(request: Request, response: Response): Promise<void> {
  const pendingHash = readPendingCookie(request.headers.cookie);
  if (!pendingHash) {
    response.json({ verified: false });
    return;
  }
  const result = await completePendingLogin(pendingHash, String(request.headers['user-agent'] ?? ''));
  if (!result) {
    response.json({ verified: false });
    return;
  }
  response.cookie(SESSION_COOKIE, result.token, sessionCookieOptions());
  response.cookie(DEVICE_COOKIE, result.deviceToken, deviceCookieOptions());
  response.clearCookie(PENDING_COOKIE, { path: '/' });
  response.json({ ok: true, verified: true, user: result.user });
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
  // El dispositivo verificado se conserva: logout no debe pedir verificación de nuevo.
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
