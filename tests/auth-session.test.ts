import { afterEach, describe, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import type { AuthMe } from '../src/shared/types';
import { ApiError } from '../src/client/lib/api';
import { resolveAuthCheckFailure } from '../src/client/lib/auth-session';
import {
  OFFLINE_TTL_MS,
  clearOfflineSessionData,
  readAuthSnapshot,
  saveAuthSnapshot,
} from '../src/client/lib/offline-cache';

function makeMe(overrides: Partial<AuthMe['user']> = {}): AuthMe {
  return {
    authenticated: true,
    user: {
      id: 7,
      email: 'socio@example.com',
      role: 'member',
      gymId: 1,
      memberId: 2,
      mustChangePassword: false,
      gymName: 'Gimnasio',
      gymPhone: '',
      gymTheme: 'emerald',
      gymAdminName: '',
      ...overrides,
    },
    gymName: 'Gimnasio',
    gymPhone: '',
    gymTheme: 'emerald',
    gymAdminName: '',
  };
}

function createMemoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key) => data.get(key) ?? null,
    key: (index) => Array.from(data.keys())[index] ?? null,
    removeItem: (key) => {
      data.delete(key);
    },
    setItem: (key, value) => {
      data.set(key, String(value));
    },
  };
}

function stubStorage(): Storage {
  const storage = createMemoryStorage();
  vi.stubGlobal('window', { localStorage: storage });
  return storage;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('resolución de fallos al validar sesión', () => {
  it('un 401 cierra la sesión', () => {
    expect(resolveAuthCheckFailure(new ApiError(401, 'UNAUTHORIZED', 'Sesión vencida'))).toEqual({
      kind: 'unauthorized',
    });
  });

  it('sin red usa el snapshot vigente del socio', () => {
    stubStorage();
    saveAuthSnapshot(makeMe());
    const failure = resolveAuthCheckFailure(new ApiError(0, 'NETWORK_ERROR', 'Sin red'));
    expect(failure.kind).toBe('offline');
    if (failure.kind === 'offline') {
      expect(failure.snapshot.me.user.id).toBe(7);
    }
  });

  it('sin red sin snapshot o con snapshot vencido no autentica', () => {
    const storage = stubStorage();
    const networkError = new ApiError(0, 'NETWORK_ERROR', 'Sin red');
    expect(resolveAuthCheckFailure(networkError)).toEqual({ kind: 'offline-unavailable' });

    saveAuthSnapshot(makeMe());
    const key = storage.key(0)!;
    const snapshot = JSON.parse(storage.getItem(key)!) as { cachedAt: number };
    snapshot.cachedAt = Date.now() - OFFLINE_TTL_MS - 1;
    storage.setItem(key, JSON.stringify(snapshot));

    expect(resolveAuthCheckFailure(networkError)).toEqual({ kind: 'offline-unavailable' });
  });

  it('no guarda snapshot offline para admin', () => {
    stubStorage();
    saveAuthSnapshot(makeMe({ role: 'admin' }));
    expect(
      resolveAuthCheckFailure(new ApiError(0, 'NETWORK_ERROR', 'Sin red')),
    ).toEqual({ kind: 'offline-unavailable' });
  });

  it('propaga errores del servidor sin tratarlos como falta de red', () => {
    stubStorage();
    saveAuthSnapshot(makeMe());
    expect(
      resolveAuthCheckFailure(new ApiError(500, 'INTERNAL_ERROR', 'Error del servidor')),
    ).toEqual({ kind: 'error', message: 'Error del servidor' });
  });

  it('al reconectar renueva snapshot o cierra sesión y limpia caché si el servidor da 401', async () => {
    const storage = stubStorage();
    saveAuthSnapshot(makeMe({ gymName: 'Viejo' }));
    expect(
      resolveAuthCheckFailure(new ApiError(0, 'NETWORK_ERROR', 'Sin red')).kind,
    ).toBe('offline');

    saveAuthSnapshot(makeMe({ email: 'nuevo@example.com' }));
    expect(readAuthSnapshot()?.me.user.email).toBe('nuevo@example.com');

    const queryClient = new QueryClient();
    queryClient.setQueryData(['me-profile'], { profile: { id: 1 } });
    expect(
      resolveAuthCheckFailure(new ApiError(401, 'UNAUTHORIZED', 'Sesión vencida')),
    ).toEqual({ kind: 'unauthorized' });
    await clearOfflineSessionData(queryClient);
    expect(readAuthSnapshot()).toBeNull();
    expect(queryClient.getQueryData(['me-profile'])).toBeUndefined();
    expect(storage.length).toBe(0);
  });
});
