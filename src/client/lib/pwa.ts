let waitingWorker: ServiceWorker | null = null;
let updateListener: (() => void) | null = null;
let applyingUpdate = false;

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export type PwaInstallMode = 'installed' | 'prompt' | 'ios' | 'unavailable';

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let installed = false;
let installListener: (() => void) | null = null;

function standaloneMedia(): MediaQueryList | null {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return null;
  return window.matchMedia('(display-mode: standalone)');
}

export function isStandalonePwa(): boolean {
  if (typeof navigator === 'undefined') return false;
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return iosStandalone || Boolean(standaloneMedia()?.matches);
}

export function isIosUserAgent(userAgent: string): boolean {
  return /iPad|iPhone|iPod/.test(userAgent);
}

function isIosDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return (
    isIosUserAgent(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

export function getPwaInstallMode(): PwaInstallMode {
  if (installed || isStandalonePwa()) return 'installed';
  if (deferredPrompt) return 'prompt';
  if (isIosDevice()) return 'ios';
  return 'unavailable';
}

export function subscribePwaInstall(listener: () => void): () => void {
  installListener = listener;
  return () => {
    if (installListener === listener) installListener = null;
  };
}

export async function promptPwaInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  const event = deferredPrompt;
  if (!event) return 'unavailable';
  deferredPrompt = null;
  try {
    await event.prompt();
    const { outcome } = await event.userChoice;
    if (outcome === 'accepted') installed = true;
    return outcome;
  } finally {
    installListener?.();
  }
}

if (typeof window !== 'undefined') {
  installed = isStandalonePwa();
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    installListener?.();
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    installed = true;
    installListener?.();
  });
  standaloneMedia()?.addEventListener?.('change', () => {
    installed = isStandalonePwa();
    if (installed) deferredPrompt = null;
    installListener?.();
  });
}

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
