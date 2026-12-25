let waitingWorker: ServiceWorker | null = null;
let updateListener: (() => void) | null = null;
let applyingUpdate = false;

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

interface NavigatorWithInstall extends Navigator {
  install?: () => Promise<void>;
}

export function supportsWebInstall(): boolean {
  if (typeof navigator === 'undefined') return false;
  return typeof (navigator as NavigatorWithInstall).install === 'function';
}

export function supportsInstallElement(): boolean {
  return typeof window !== 'undefined' && 'HTMLInstallElement' in window;
}

export function markPwaInstalled(): void {
  deferredPrompt = null;
  installed = true;
  installListener?.();
}

export function hasInstallPrompt(): boolean {
  return deferredPrompt !== null;
}

export function getChromeMajorVersion(userAgent: string): number | null {
  const match = userAgent.match(/(?:Chrome|CriOS)\/(\d+)/);
  return match ? Number(match[1]) : null;
}

export type PwaInstallMode = 'installed' | 'prompt' | 'guide';

export type PwaGuide =
  | 'ios-safari'
  | 'ios-other'
  | 'android'
  | 'desktop'
  | 'in-app';

export interface PwaClientInfo {
  userAgent: string;
  platform: string;
  maxTouchPoints: number;
}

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

export function isIosDeviceInfo(info: Partial<PwaClientInfo> = {}): boolean {
  return (
    isIosUserAgent(info.userAgent ?? '') ||
    (info.platform === 'MacIntel' && (info.maxTouchPoints ?? 0) > 1)
  );
}

export function isInAppBrowser(userAgent: string): boolean {
  return /FBAN|FBAV|FB_IAB|Instagram|Line\/|WhatsApp|Twitter|TikTok|MicroMessenger|Snapchat|LinkedInApp|\bwv\b/i.test(
    userAgent,
  );
}

export function isAndroidAppReferrer(referrer: string): boolean {
  return /^android-app:\/\//i.test(referrer);
}

function isIosNonSafariBrowser(userAgent: string): boolean {
  return (
    /CriOS|FxiOS|EdgiOS|OPiOS|YaBrowser|DuckDuckGo/i.test(userAgent) ||
    !/Safari\//i.test(userAgent)
  );
}

export function detectPwaGuide(info: PwaClientInfo): PwaGuide {
  if (isInAppBrowser(info.userAgent)) return 'in-app';
  if (isIosDeviceInfo(info)) {
    return isIosNonSafariBrowser(info.userAgent) ? 'ios-other' : 'ios-safari';
  }
  if (/Android/i.test(info.userAgent)) return 'android';
  return 'desktop';
}

export function getPwaGuide(): PwaGuide {
  if (typeof navigator === 'undefined') return 'desktop';
  if (typeof document !== 'undefined' && isAndroidAppReferrer(document.referrer)) return 'in-app';
  return detectPwaGuide({
    userAgent: navigator.userAgent,
    platform: navigator.platform,
    maxTouchPoints: navigator.maxTouchPoints,
  });
}

export function getPwaInstallMode(): PwaInstallMode {
  if (installed || isStandalonePwa()) return 'installed';
  if (supportsWebInstall() || deferredPrompt) return 'prompt';
  return 'guide';
}

export function subscribePwaInstall(listener: () => void): () => void {
  installListener = listener;
  return () => {
    if (installListener === listener) installListener = null;
  };
}

export async function promptPwaInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  if (typeof navigator !== 'undefined') {
    const webInstall = (navigator as NavigatorWithInstall).install;
    if (typeof webInstall === 'function') {
      try {
        await webInstall.call(navigator);
        installed = true;
        installListener?.();
        return 'accepted';
      } catch (error) {
        if (typeof error === 'object' && error !== null && 'name' in error && error.name === 'AbortError') {
          return 'unavailable';
        }
        throw error;
      }
    }
  }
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
    markPwaInstalled();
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
