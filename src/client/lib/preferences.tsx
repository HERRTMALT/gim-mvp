import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { ThemeAccent } from '../../shared/types';

export type ColorMode = 'light' | 'dark' | 'system';
export type Contrast = 'normal' | 'high';
export type FontSize = 'normal' | 'large';
export type Motion = 'normal' | 'reduced';

type Preferences = {
  mode: ColorMode;
  contrast: Contrast;
  fontSize: FontSize;
  accent: ThemeAccent;
  motion: Motion;
};

type PreferencesContextValue = Preferences & {
  setMode: (mode: ColorMode) => void;
  setContrast: (contrast: Contrast) => void;
  setFontSize: (fontSize: FontSize) => void;
  setAccent: (accent: ThemeAccent) => void;
  setMotion: (motion: Motion) => void;
};

const STORAGE_KEY = 'gym.preferences.v1';

const DEFAULT_PREFERENCES: Preferences = {
  mode: 'system',
  contrast: 'normal',
  fontSize: 'normal',
  accent: 'emerald',
  motion: 'normal',
};

const MODES: ColorMode[] = ['light', 'dark', 'system'];
const CONTRASTS: Contrast[] = ['normal', 'high'];
const FONT_SIZES: FontSize[] = ['normal', 'large'];
const ACCENTS: ThemeAccent[] = ['emerald','teal','cyan','blue','indigo','violet','rose','orange','amber','slate'];
const MOTIONS: Motion[] = ['normal', 'reduced'];

const PreferencesContext = createContext<PreferencesContextValue | null>(null);

function readStored(): Preferences {
  if (typeof window === 'undefined') return DEFAULT_PREFERENCES;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<Preferences>;
    return {
      mode: MODES.includes(parsed.mode as ColorMode)
        ? (parsed.mode as ColorMode)
        : DEFAULT_PREFERENCES.mode,
      contrast: CONTRASTS.includes(parsed.contrast as Contrast)
        ? (parsed.contrast as Contrast)
        : DEFAULT_PREFERENCES.contrast,
      fontSize: FONT_SIZES.includes(parsed.fontSize as FontSize)
        ? (parsed.fontSize as FontSize)
        : DEFAULT_PREFERENCES.fontSize,
      accent: ACCENTS.includes(parsed.accent as ThemeAccent)
        ? (parsed.accent as ThemeAccent)
        : DEFAULT_PREFERENCES.accent,
      motion: MOTIONS.includes(parsed.motion as Motion)
        ? (parsed.motion as Motion)
        : DEFAULT_PREFERENCES.motion,
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

function resolveMode(mode: ColorMode): 'light' | 'dark' {
  if (mode !== 'system') return mode;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function applyToDom(preferences: Preferences): void {
  const root = document.documentElement;
  const resolved = resolveMode(preferences.mode);
  root.dataset.mode = resolved;
  root.dataset.contrast = preferences.contrast;
  root.dataset.font = preferences.fontSize;
  root.dataset.accent = preferences.accent;
  root.dataset.motion = preferences.motion;
  root.style.colorScheme = resolved;
}

function persist(preferences: Preferences): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences));
  } catch {
    // Sin almacenamiento disponible: las preferencias duran lo que la sesión.
  }
}

/** Aplica las preferencias guardadas antes del primer render de React. */
export function applyStoredPreferences(): void {
  if (typeof window === 'undefined') return;
  applyToDom(readStored());
}

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [preferences, setPreferences] = useState<Preferences>(readStored);

  useEffect(() => {
    applyToDom(preferences);
    persist(preferences);
  }, [preferences]);

  // Si el modo es "sistema", seguir los cambios del sistema operativo.
  useEffect(() => {
    if (preferences.mode !== 'system') return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => applyToDom(preferences);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, [preferences]);

  const setMode = useCallback((mode: ColorMode) => {
    setPreferences((current) => ({ ...current, mode }));
  }, []);

  const setContrast = useCallback((contrast: Contrast) => {
    setPreferences((current) => ({ ...current, contrast }));
  }, []);

  const setFontSize = useCallback((fontSize: FontSize) => {
    setPreferences((current) => ({ ...current, fontSize }));
  }, []);

  const setAccent = useCallback((accent: ThemeAccent) => {
    setPreferences((current) => (current.accent === accent ? current : { ...current, accent }));
  }, []);

  const setMotion = useCallback((motion: Motion) => {
    setPreferences((current) => ({ ...current, motion }));
  }, []);

  const value = useMemo(
    () => ({ ...preferences, setMode, setContrast, setFontSize, setAccent, setMotion }),
    [preferences, setMode, setContrast, setFontSize, setAccent, setMotion],
  );

  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

export function usePreferences(): PreferencesContextValue {
  const context = useContext(PreferencesContext);
  if (!context) throw new Error('usePreferences debe usarse dentro de PreferencesProvider');
  return context;
}
