import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

type FetchListener = (event: {
  request: { method: string; mode: string; url: string };
  respondWith: (response: Promise<Response>) => void;
  waitUntil?: (promise: Promise<unknown>) => void;
}) => void;

type LifecycleListener = (event: { waitUntil: (promise: Promise<unknown>) => void }) => void;

type MessageListener = (event: { data?: { type?: string } }) => void;

function createServiceWorkerHarness() {
  const source = readFileSync('src/client/pwa/service-worker.js', 'utf8')
    .replace('__CACHE_VERSION__', 'test')
    .replace('__PRECACHE__', JSON.stringify(['/index.html', '/assets/app.js']));

  const cacheStores = new Map<string, Map<string, Response>>();
  const listeners = new Map<string, FetchListener | LifecycleListener | MessageListener>();
  const skipWaiting = vi.fn(async () => undefined);
  const fetchMock = vi.fn(async (input: string | { url: string }) => {
    const url = typeof input === 'string' ? input : input.url;
    return new Response(`network:${url}`, { status: 200 });
  });

  const cacheFor = (name: string) => {
    let store = cacheStores.get(name);
    if (!store) {
      store = new Map();
      cacheStores.set(name, store);
    }
    return store;
  };
  const keyOf = (input: string | { url: string }) => {
    if (typeof input === 'string') return input;
    return new URL(input.url).pathname;
  };

  const caches = {
    open: async (name: string) => {
      const store = cacheFor(name);
      return {
        addAll: async (urls: string[]) => {
          for (const url of urls) store.set(url, new Response(`cached:${url}`, { status: 200 }));
        },
        put: async (input: string | { url: string }, response: Response) => {
          store.set(keyOf(input), response.clone());
        },
      };
    },
    keys: async () => Array.from(cacheStores.keys()),
    delete: async (name: string) => cacheStores.delete(name),
    match: async (input: string | { url: string }) => {
      const key = keyOf(input);
      for (const store of cacheStores.values()) {
        const cached = store.get(key);
        if (cached) return cached.clone();
      }
      return undefined;
    },
  };

  const self = {
    location: { origin: 'https://app.test' },
    addEventListener: (
      type: string,
      listener: FetchListener | LifecycleListener | MessageListener,
    ) => {
      listeners.set(type, listener);
    },
    clients: { claim: async () => undefined },
    skipWaiting,
  };

  runInNewContext(source, { self, caches, fetch: fetchMock, Response, URL });

  const dispatchFetch = (request: { method?: string; mode?: string; url: string }) => {
    let response: Promise<Response> | undefined;
    const event = {
      request: {
        method: request.method ?? 'GET',
        mode: request.mode ?? 'cors',
        url: request.url,
      },
      respondWith: (promise: Promise<Response>) => {
        response = promise;
      },
    };
    (listeners.get('fetch') as FetchListener)(event);
    return response;
  };

  const runLifecycle = async (type: 'install' | 'activate') => {
    let work: Promise<unknown> | undefined;
    (listeners.get(type) as LifecycleListener)({
      waitUntil: (promise) => {
        work = promise;
      },
    });
    await work;
  };

  const sendMessage = (data: { type?: string }) => {
    (listeners.get('message') as MessageListener)({ data });
  };

  return { dispatchFetch, runLifecycle, sendMessage, skipWaiting, fetchMock, cacheStores };
}

describe('service worker', () => {
  it('precachea el shell y limpia versiones viejas', async () => {
    const { runLifecycle, cacheStores } = createServiceWorkerHarness();
    cacheStores.set('herrt-fit-shell-old', new Map());
    await runLifecycle('install');
    await runLifecycle('activate');
    expect(cacheStores.has('herrt-fit-shell-test')).toBe(true);
    expect(cacheStores.has('herrt-fit-shell-old')).toBe(false);
    expect(cacheStores.get('herrt-fit-shell-test')?.has('/index.html')).toBe(true);
    expect(cacheStores.get('herrt-fit-shell-test')?.has('/assets/app.js')).toBe(true);
  });

  it('activa la versión nueva al recibir SKIP_WAITING', () => {
    const { sendMessage, skipWaiting } = createServiceWorkerHarness();
    sendMessage({ type: 'SKIP_WAITING' });
    expect(skipWaiting).toHaveBeenCalledOnce();
    sendMessage({ type: 'OTRO' });
    expect(skipWaiting).toHaveBeenCalledOnce();
  });

  it('no intercepta ni cachea peticiones /api', async () => {
    const { dispatchFetch, fetchMock } = createServiceWorkerHarness();
    expect(dispatchFetch({ url: 'https://app.test/api/me/profile' })).toBeUndefined();
    expect(
      dispatchFetch({ method: 'POST', url: 'https://app.test/api/me/training' }),
    ).toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('no intercepta orígenes externos', () => {
    const { dispatchFetch, fetchMock } = createServiceWorkerHarness();
    expect(dispatchFetch({ url: 'https://cdn.example.com/app.js' })).toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('navegación usa red primero y cae al shell cacheado sin conexión', async () => {
    const { dispatchFetch, runLifecycle, fetchMock } = createServiceWorkerHarness();
    await runLifecycle('install');

    fetchMock.mockRejectedValueOnce(new Error('offline'));
    const offline = dispatchFetch({ mode: 'navigate', url: 'https://app.test/portal' });
    expect(await (await offline)!.text()).toBe('cached:/index.html');

    const online = dispatchFetch({ mode: 'navigate', url: 'https://app.test/portal' });
    expect(await (await online)!.text()).toBe('network:https://app.test/portal');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('assets usan caché primero y guardan los nuevos', async () => {
    const { dispatchFetch, runLifecycle, fetchMock } = createServiceWorkerHarness();
    await runLifecycle('install');

    const cached = dispatchFetch({ url: 'https://app.test/assets/app.js' });
    expect(await (await cached)!.text()).toBe('cached:/assets/app.js');
    expect(fetchMock).not.toHaveBeenCalled();

    const fresh = dispatchFetch({ url: 'https://app.test/assets/new.js' });
    expect(await (await fresh)!.text()).toBe('network:https://app.test/assets/new.js');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
