import type { QueryClient, QueryKey } from '@tanstack/react-query';
import type { AuthMe } from '../../shared/types';

const AUTH_SNAPSHOT_KEY = 'gym.auth.offline.v1';
const DB_NAME = 'herrt-fit-offline';
const DB_VERSION = 1;
const STORE_NAME = 'kv';
const QUERY_CACHE_KEY = 'queries';

export const OFFLINE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export type AuthSnapshot = {
  me: AuthMe;
  cachedAt: number;
};

export type PersistedQuery = {
  key: QueryKey;
  data: unknown;
  updatedAt: number;
};

export type PersistedCache = {
  userId: number;
  savedAt: number;
  queries: PersistedQuery[];
};

const OFFLINE_QUERY_ROOTS = new Set([
  'me-profile',
  'me-routines',
  'me-routine',
  'me-payment-info',
  'me-events',
  'me-training',
]);

export function isFreshTimestamp(timestamp: number, now = Date.now()): boolean {
  return (
    Number.isFinite(timestamp) &&
    timestamp <= now &&
    now - timestamp <= OFFLINE_TTL_MS
  );
}

export function parseAuthSnapshot(raw: string | null, now = Date.now()): AuthSnapshot | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<AuthSnapshot>;
    const me = parsed.me as Partial<AuthMe> | undefined;
    const user = me?.user;
    if (
      !user ||
      typeof user.id !== 'number' ||
      user.role !== 'member' ||
      typeof me?.gymName !== 'string' ||
      typeof me?.gymPhone !== 'string' ||
      typeof me?.gymTheme !== 'string' ||
      typeof me?.gymAdminName !== 'string' ||
      typeof parsed.cachedAt !== 'number' ||
      !isFreshTimestamp(parsed.cachedAt, now)
    ) {
      return null;
    }
    return parsed as AuthSnapshot;
  } catch {
    return null;
  }
}

export function readAuthSnapshot(now = Date.now()): AuthSnapshot | null {
  if (typeof window === 'undefined') return null;
  try {
    return parseAuthSnapshot(window.localStorage.getItem(AUTH_SNAPSHOT_KEY), now);
  } catch {
    return null;
  }
}

export function saveAuthSnapshot(me: AuthMe): void {
  if (me.user.role !== 'member') {
    clearAuthSnapshot();
    return;
  }
  try {
    window.localStorage.setItem(
      AUTH_SNAPSHOT_KEY,
      JSON.stringify({ me, cachedAt: Date.now() } satisfies AuthSnapshot),
    );
  } catch {
    // Sin almacenamiento disponible: la sesión offline no persiste.
  }
}

export function clearAuthSnapshot(): void {
  try {
    window.localStorage.removeItem(AUTH_SNAPSHOT_KEY);
  } catch {
    // Sin almacenamiento disponible: nada que limpiar.
  }
}

export function isOfflineQueryKey(key: readonly unknown[]): boolean {
  return typeof key[0] === 'string' && OFFLINE_QUERY_ROOTS.has(key[0]);
}

export function clearOfflineSessionData(queryClient: QueryClient): Promise<void> {
  clearAuthSnapshot();
  queryClient.clear();
  return clearPersistedQueries();
}

export function getLastMemberUpdateAt(queryClient: QueryClient): number | null {
  let latest = 0;
  for (const query of queryClient.getQueryCache().getAll()) {
    if (isOfflineQueryKey(query.queryKey) && query.state.dataUpdatedAt > latest) {
      latest = query.state.dataUpdatedAt;
    }
  }
  return latest || null;
}

function isPersistedCache(value: unknown): value is PersistedCache {
  if (!value || typeof value !== 'object') return false;
  const cache = value as Partial<PersistedCache>;
  return (
    typeof cache.userId === 'number' &&
    Array.isArray(cache.queries) &&
    cache.queries.every(
      (entry) =>
        entry !== null &&
        typeof entry === 'object' &&
        Array.isArray(entry.key) &&
        typeof entry.updatedAt === 'number' &&
        'data' in entry,
    )
  );
}

export function selectFreshQueries(
  cache: PersistedCache,
  userId: number,
  now = Date.now(),
): PersistedQuery[] {
  if (cache.userId !== userId) return [];
  return cache.queries.filter(
    (entry) => isOfflineQueryKey(entry.key) && isFreshTimestamp(entry.updatedAt, now),
  );
}

function openOfflineDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function readPersistedCache(): Promise<PersistedCache | null> {
  if (typeof indexedDB === 'undefined') return null;
  try {
    const db = await openOfflineDb();
    try {
      const value = await new Promise<unknown>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const request = tx.objectStore(STORE_NAME).get(QUERY_CACHE_KEY);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      return isPersistedCache(value) ? value : null;
    } finally {
      db.close();
    }
  } catch {
    return null;
  }
}

async function writePersistedCache(cache: PersistedCache): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    const db = await openOfflineDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(cache, QUERY_CACHE_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  } catch {
    // Sin IndexedDB disponible: se pierde solo la caché offline.
  }
}

export async function clearPersistedQueries(): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    const db = await openOfflineDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(QUERY_CACHE_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  } catch {
    // Sin IndexedDB disponible: nada que borrar.
  }
}

export async function persistQueries(queryClient: QueryClient): Promise<void> {
  const snapshot = readAuthSnapshot();
  if (!snapshot || snapshot.me.user.role !== 'member') {
    await clearPersistedQueries();
    return;
  }
  const now = Date.now();
  const queries = queryClient
    .getQueryCache()
    .getAll()
    .filter(
      (query) =>
        isOfflineQueryKey(query.queryKey) &&
        query.state.data !== undefined &&
        isFreshTimestamp(query.state.dataUpdatedAt, now),
    )
    .map((query) => ({
      key: query.queryKey,
      data: query.state.data,
      updatedAt: query.state.dataUpdatedAt,
    }));
  await writePersistedCache({
    userId: snapshot.me.user.id,
    savedAt: now,
    queries,
  });
}

export async function restorePersistedQueries(queryClient: QueryClient): Promise<void> {
  const snapshot = readAuthSnapshot();
  if (!snapshot) {
    await clearPersistedQueries();
    return;
  }
  const cache = await readPersistedCache();
  if (!cache) return;
  const fresh = selectFreshQueries(cache, snapshot.me.user.id, Date.now());
  if (cache.userId !== snapshot.me.user.id || fresh.length === 0) {
    await clearPersistedQueries();
    return;
  }
  for (const entry of fresh) {
    queryClient.setQueryData(entry.key, entry.data, { updatedAt: entry.updatedAt });
  }
}

export function startQueryPersistence(queryClient: QueryClient): () => void {
  let timer: number | undefined;
  const flush = () => {
    if (timer === undefined) return;
    window.clearTimeout(timer);
    timer = undefined;
    void persistQueries(queryClient);
  };
  const schedule = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      timer = undefined;
      void persistQueries(queryClient);
    }, 250);
  };
  const unsubscribe = queryClient.getQueryCache().subscribe(schedule);
  window.addEventListener('pagehide', flush);
  return () => {
    unsubscribe();
    window.clearTimeout(timer);
    window.removeEventListener('pagehide', flush);
  };
}
