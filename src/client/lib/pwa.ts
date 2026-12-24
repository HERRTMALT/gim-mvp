let waitingWorker: ServiceWorker | null = null;
let updateListener: (() => void) | null = null;
let applyingUpdate = false;

export function subscribePwaUpdate(listener: () => void): () => void {
  updateListener = listener;
  return () => {
    if (updateListener === listener) updateListener = null;
  };
}

export function applyPwaUpdate(): void {
  if (!waitingWorker) return;
  applyingUpdate = true;
  waitingWorker.postMessage({ type: 'SKIP_WAITING' });
}

export function registerPwa(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;

  const notify = (worker: ServiceWorker) => {
    waitingWorker = worker;
    updateListener?.();
  };

  void navigator.serviceWorker.register('/sw.js').then((registration) => {
    if (registration.waiting) notify(registration.waiting);
    registration.addEventListener('updatefound', () => {
      const worker = registration.installing;
      if (!worker) return;
      worker.addEventListener('statechange', () => {
        if (worker.state === 'installed' && navigator.serviceWorker.controller) {
          notify(worker);
        }
      });
    });
  });

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (applyingUpdate) window.location.reload();
  });
}
