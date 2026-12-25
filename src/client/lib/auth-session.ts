import { ApiError, getErrorMessage } from './api';
import { readAuthSnapshot, type AuthSnapshot } from './offline-cache';

export type AuthCheckFailure =
  | { kind: 'unauthorized' }
  | { kind: 'offline'; snapshot: AuthSnapshot }
  | { kind: 'offline-unavailable' }
  | { kind: 'error'; message: string };

export function resolveAuthCheckFailure(error: unknown, now = Date.now()): AuthCheckFailure {
  if (error instanceof ApiError && error.status === 401) return { kind: 'unauthorized' };
  if (error instanceof ApiError && error.status === 0) {
    const snapshot = readAuthSnapshot(now);
    if (snapshot) return { kind: 'offline', snapshot };
    return { kind: 'offline-unavailable' };
  }
  return { kind: 'error', message: getErrorMessage(error) };
}
