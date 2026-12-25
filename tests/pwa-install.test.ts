import { describe, expect, it, vi } from 'vitest';
import {
  detectPwaGuide,
  getChromeMajorVersion,
  getPwaInstallMode,
  isAndroidAppReferrer,
  isInAppBrowser,
  promptPwaInstall,
  supportsInstallElement,
  supportsWebInstall,
  type PwaClientInfo,
} from '../src/client/lib/pwa';

const androidChrome: PwaClientInfo = {
  userAgent:
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
  platform: 'Linux armv8l',
  maxTouchPoints: 5,
};

const iosSafari: PwaClientInfo = {
  userAgent:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
  platform: 'iPhone',
  maxTouchPoints: 5,
};

const ipadDesktopMode: PwaClientInfo = {
  userAgent:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/604.1',
  platform: 'MacIntel',
  maxTouchPoints: 5,
};

const desktopChrome: PwaClientInfo = {
  userAgent:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  platform: 'Win32',
  maxTouchPoints: 0,
};

describe('guía de instalación PWA', () => {
  it('detecta Android Chrome', () => {
    expect(detectPwaGuide(androidChrome)).toBe('android');
  });

  it('detecta iOS Safari y iPad en modo escritorio', () => {
    expect(detectPwaGuide(iosSafari)).toBe('ios-safari');
    expect(detectPwaGuide(ipadDesktopMode)).toBe('ios-safari');
  });

  it('detecta navegadores no Safari en iOS', () => {
    expect(
      detectPwaGuide({
        ...iosSafari,
        userAgent:
          'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/120.0.6099.119 Mobile/15E148 Safari/604.1',
      }),
    ).toBe('ios-other');
  });

  it('detecta navegadores embebidos y WebView', () => {
    expect(
      detectPwaGuide({
        ...iosSafari,
        userAgent:
          'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 312.0.0.23.111',
      }),
    ).toBe('in-app');
    expect(
      detectPwaGuide({
        ...androidChrome,
        userAgent:
          'Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.0.0 Mobile Safari/537.36 WhatsApp/2.24.1',
      }),
    ).toBe('in-app');
    expect(isInAppBrowser(androidChrome.userAgent)).toBe(false);
  });

  it('usa la guía de escritorio en Chrome de escritorio', () => {
    expect(detectPwaGuide(desktopChrome)).toBe('desktop');
  });

  it('muestra la guía manual cuando no hay prompt nativo', () => {
    expect(getPwaInstallMode()).toBe('guide');
  });

  it('trata como no disponible un AbortError de la Web Install API y abre la guía', async () => {
    vi.stubGlobal('navigator', {
      install: vi.fn(async () => {
        throw { name: 'AbortError' };
      }),
    });
    try {
      expect(await promptPwaInstall()).toBe('unavailable');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('detecta la versión mayor de Chrome', () => {
    expect(
      getChromeMajorVersion(
        'Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/158.0.8127.92 Mobile Safari/537.36',
      ),
    ).toBe(158);
    expect(getChromeMajorVersion('Mozilla/5.0 Firefox/140.0')).toBeNull();
  });

  it('detecta el elemento nativo <install> y referrers de Android', () => {
    vi.stubGlobal('window', { HTMLInstallElement: function HTMLInstallElement() {} });
    try {
      expect(supportsInstallElement()).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
    expect(isAndroidAppReferrer('android-app://com.whatsapp/')).toBe(true);
    expect(isAndroidAppReferrer('https://gim-mvp-kla6.vercel.app/')).toBe(false);
  });

  it('usa la Web Install API como prompt nativo cuando existe', async () => {
    const install = vi.fn(async () => undefined);
    vi.stubGlobal('navigator', { install });
    try {
      expect(supportsWebInstall()).toBe(true);
      expect(getPwaInstallMode()).toBe('prompt');
      expect(await promptPwaInstall()).toBe('accepted');
      expect(install).toHaveBeenCalledOnce();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
