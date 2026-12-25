import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import type { AuthMe } from '../src/shared/types';
import {
  OFFLINE_TTL_MS,
  clearAuthSnapshot,
  clearOfflineSessionData,
  clearPersistedQueries,
  isOfflineQueryKey,
  persistQueries,
  readAuthSnapshot,
  restorePersistedQueries,
  saveAuthSnapshot,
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

class FakeRequest<T = unknown> {
  onsuccess: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onupgradeneeded: (() => void) | null = null;
  result: T | undefined;
  error: unknown = null;
}

type FakeStores = Map<string, Map<unknown, unknown>>;

function createTransaction(stores: FakeStores, storeName: string, mode: string) {
  const operations: (() => void)[] = [];
  const tx = {
    oncomplete: null as (() => void) | null,
    onerror: null as (() => void) | null,
    onabort: null as (() => void) | null,
    error: null as unknown,
    objectStore(_name: string) {
      const map = stores.get(storeName);
      if (!map) throw new Error(`Store inexistente: ${storeName}`);
      return {
        get(key: unknown) {
          const request = new FakeRequest<unknown>();
          operations.push(() => {
            request.result = map.get(key);
            request.onsuccess?.();
          });
          return request;
        },
        put(value: unknown, key: unknown) {
          if (mode !== 'readwrite') throw new Error('Transacción de solo lectura');
          const request = new FakeRequest<undefined>();
          operations.push(() => {
            map.set(key, value);
            request.onsuccess?.();
          });
          return request;
        },
        delete(key: unknown) {
          if (mode !== 'readwrite') throw new Error('Transacción de solo lectura');
          const request = new FakeRequest<undefined>();
          operations.push(() => {
            map.delete(key);
            request.onsuccess?.();
          });
          return request;
        },
      };
    },
  };
  queueMicrotask(() => {
    for (const operation of operations) operation();
    tx.oncomplete?.();
  });
  return tx;
}

function createFakeIndexedDB() {
  const databases = new Map<string, FakeStores>();
  return {
    open(name: string) {
      const request = new FakeRequest<{
        objectStoreNames: { contains: (store: string) => boolean };
        createObjectStore: (store: string) => void;
        close: () => void;
        transaction: (storeName: string, mode: string) => ReturnType<typeof createTransaction>;
      }>();
      queueMicrotask(() => {
        let stores = databases.get(name);
        const isNew = !stores;
        if (!stores) {
          stores = new Map();
          databases.set(name, stores);
        }
        const db = {
          objectStoreNames: { contains: (store: string) => stores!.has(store) },
          createObjectStore: (store: string) => {
            stores!.set(store, new Map());
          },
          close: () => {},
          transaction: (storeName: string, mode: string) =>
            createTransaction(stores!, storeName, mode),
        };
        request.result = db;
        if (isNew) request.onupgradeneeded?.();
        request.onsuccess?.();
      });
      return request;
    },
  };
}

let storage: Storage;

beforeEach(() => {
  storage = createMemoryStorage();
  vi.stubGlobal('window', { localStorage: storage });
  vi.stubGlobal('indexedDB', createFakeIndexedDB());
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('persistencia offline del socio', () => {
  it('guarda snapshot solo para socios y lo limpia al cerrar sesión', () => {
    saveAuthSnapshot(makeMe());
    expect(readAuthSnapshot()?.me.user.id).toBe(7);

    saveAuthSnapshot(makeMe({ role: 'admin' }));
    expect(readAuthSnapshot()).toBeNull();
  });

  it('filtra claves permitidas y descarta consultas vencidas o ajenas', () => {
    for (const key of [
      ['me-profile'],
      ['me-routines'],
      ['me-routine', 12],
      ['me-payment-info'],
      ['me-events'],
      ['me-training'],
    ]) {
      expect(isOfflineQueryKey(key)).toBe(true);
    }
    for (const key of [['members'], ['dashboard'], ['auth-me'], ['gym-reminders'], ['me-extra']]) {
      expect(isOfflineQueryKey(key)).toBe(false);
    }

    const now = 1_000_000;
    const cache = {
      userId: 7,
      savedAt: now,
      queries: [
        { key: ['me-profile'], data: { ok: true }, updatedAt: now - 1_000 },
        { key: ['members'], data: { secret: true }, updatedAt: now - 1_000 },
        { key: ['me-events'], data: [], updatedAt: now - OFFLINE_TTL_MS - 1 },
      ],
    };
    expect(selectFreshQueries(cache, 7, now).map((entry) => entry.key)).toEqual([['me-profile']]);
    expect(selectFreshQueries(cache, 8, now)).toEqual([]);
  });

  it('persiste solo consultas permitidas y vigentes', async () => {
    saveAuthSnapshot(makeMe());
    const queryClient = new QueryClient();
    queryClient.setQueryData(['me-profile'], { profile: { id: 1 } });
    queryClient.setQueryData(['me-routines'], { routines: [] });
    queryClient.setQueryData(['members'], { members: [1] });
    queryClient.setQueryData(['me-events'], { events: [] }, {
      updatedAt: Date.now() - OFFLINE_TTL_MS - 1,
    });

    await persistQueries(queryClient);

    const restored = new QueryClient();
    await restorePersistedQueries(restored);
    expect(restored.getQueryData(['me-profile'])).toEqual({ profile: { id: 1 } });
    expect(restored.getQueryData(['me-routines'])).toEqual({ routines: [] });
    expect(restored.getQueryData(['members'])).toBeUndefined();
    expect(restored.getQueryData(['me-events'])).toBeUndefined();
  });

  it('descarta caché de otro usuario y limpia cuando no hay sesión', async () => {
    saveAuthSnapshot(makeMe({ id: 7 }));
    const queryClient = new QueryClient();
    queryClient.setQueryData(['me-profile'], { profile: { id: 1 } });
    await persistQueries(queryClient);

    saveAuthSnapshot(makeMe({ id: 8 }));
    const otherUser = new QueryClient();
    await restorePersistedQueries(otherUser);
    expect(otherUser.getQueryData(['me-profile'])).toBeUndefined();

    saveAuthSnapshot(makeMe({ id: 7 }));
    const previousUser = new QueryClient();
    await restorePersistedQueries(previousUser);
    expect(previousUser.getQueryData(['me-profile'])).toBeUndefined();

    clearAuthSnapshot();
    const anonymous = new QueryClient();
    await restorePersistedQueries(anonymous);
    expect(anonymous.getQueryData(['me-profile'])).toBeUndefined();
  });

  it('limpia snapshot, caché de queries y datos persistidos en logout/401', async () => {
    saveAuthSnapshot(makeMe());
    const queryClient = new QueryClient();
    queryClient.setQueryData(['me-profile'], { profile: { id: 1 } });
    await persistQueries(queryClient);

    await clearOfflineSessionData(queryClient);
    expect(readAuthSnapshot()).toBeNull();
    expect(queryClient.getQueryData(['me-profile'])).toBeUndefined();

    saveAuthSnapshot(makeMe());
    const restored = new QueryClient();
    await restorePersistedQueries(restored);
    expect(restored.getQueryData(['me-profile'])).toBeUndefined();

    await clearPersistedQueries();
  });
});
