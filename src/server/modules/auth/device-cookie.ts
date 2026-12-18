import { parseCookie } from 'cookie';

export const DEVICE_COOKIE = 'gym_device';

export function readDeviceCookie(header: string | undefined): string | undefined {
  if (!header) return undefined;
  return parseCookie(header)[DEVICE_COOKIE];
}
