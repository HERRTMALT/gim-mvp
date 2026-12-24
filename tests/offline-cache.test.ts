import { describe, expect, it } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import type { AuthMe } from '../src/shared/types';
import {
  OFFLINE_TTL_MS,
  getLastMemberUpdateAt,
  isFreshTimestamp,
  isOfflineQueryKey,
  parseAuthSnapshot,
  selectFreshQueries,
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

describe('snapshot de sesión offline', () => {
  it('acepta un socio con snapshot vigente', () => {
    const now = 1_000_000;
    const raw = JSON.stringify({ me: makeMe(), cachedAt: now - 60_000 });
    expect(parseAuthSnapshot(raw, now)?.me.user.id).toBe(7);
  });

  it('rechaza snapshots vencidos, inválidos o de roles que no son socio', () => {
    const now = 1_000_000;
    expect(
      parseAuthSnapshot(JSON.stringify({ me: makeMe(), cachedAt: now - OFFLINE_TTL_MS - 1 }), now),
    ).toBeNull();
    expect(parseAuthSnapshot('no-es-json', now)).toBeNull();
    expect(
      parseAuthSnapshot(
        JSON.stringify({
          me: makeMe({ role: 'admin' }),
          cachedAt: now,
        }),
        now,
      ),
    ).toBeNull();
  });

  it('considera vencido un timestamp futuro o fuera del TTL', () => {
    const now = 1_000_000;
    expect(isFreshTimestamp(now - OFFLINE_TTL_MS, now)).toBe(true);
    expect(isFreshTimestamp(now - OFFLINE_TTL_MS - 1, now)).toBe(false);
    expect(isFreshTimestamp(now + 1, now)).toBe(false);
  });
});

describe('caché de consultas offline', () => {
  it('solo acepta claves del portal del socio', () => {
    expect(isOfflineQueryKey(['me-profile'])).toBe(true);
    expect(isOfflineQueryKey(['me-routine', 12])).toBe(true);
    expect(isOfflineQueryKey(['member', 12])).toBe(false);
    expect(isOfflineQueryKey(['dashboard'])).toBe(false);
  });

  it('descarta entradas vencidas y de otro usuario', () => {
    const now = 1_000_000;
    const fresh = { key: ['me-profile'], data: { ok: true }, updatedAt: now - 1_000 };
    const expired = { key: ['me-routines'], data: [], updatedAt: now - OFFLINE_TTL_MS - 1 };
    const cache = { userId: 7, savedAt: now, queries: [fresh, expired] };
    expect(selectFreshQueries(cache, 7, now)).toEqual([fresh]);
    expect(selectFreshQueries(cache, 8, now)).toEqual([]);
  });

  it('informa la última actualización solo de consultas del socio', () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(['members'], { members: [] }, { updatedAt: 9_000 });
    expect(getLastMemberUpdateAt(queryClient)).toBeNull();
    queryClient.setQueryData(['me-profile'], { profile: null }, { updatedAt: 5_000 });
    queryClient.setQueryData(['me-routine', 1], { routine: null }, { updatedAt: 8_000 });
    expect(getLastMemberUpdateAt(queryClient)).toBe(8_000);
  });
});
