import { parseCookie } from 'cookie';

export const DEVICE_COOKIE = 'gym_device';
export const PENDING_COOKIE = 'gym_login_pending';

export function readDeviceCookie(header: string | undefined): string | undefined {
  if (!header) return undefined;
  return parseCookie(header)[DEVICE_COOKIE];
}

/** Hash del desafío de email; se guarda en el navegador que pidió el login. */
export function readPendingCookie(header: string | undefined): string | undefined {
  if (!header) return undefined;
  return parseCookie(header)[PENDING_COOKIE];
}
