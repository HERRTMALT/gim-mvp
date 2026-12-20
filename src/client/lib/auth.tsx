import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { AuthMe, AuthUser, Role, ThemeAccent } from '../../shared/types';
import { ApiError, api, getErrorMessage } from './api';
import { usePreferences } from './preferences';

type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated' | 'error';

type AuthContextValue = {
  status: AuthStatus;
  user: AuthUser | null;
  gymName: string;
  gymPhone: string;
  gymTheme: ThemeAccent;
  gymAdminName: string;
  authError: string | null;
  retryAuth: () => Promise<void>;
  login: (email: string, password: string) => Promise<AuthUser | null>;
  logout: () => Promise<void>;
  applyGymAppearance: (appearance: {
    themeAccent: ThemeAccent;
    adminDisplayName: string;
  }) => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function homePathForRole(role: Role, gymId: number | null = null): string {
  if (role === 'super_admin') return '/general';
  if (role === 'member') return gymId === null ? '/portal/elegir-gimnasio' : '/portal';
  return '/';
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [gymName, setGymName] = useState('Gimnasio');
  const [gymPhone, setGymPhone] = useState('');
  const [gymTheme, setGymTheme] = useState<ThemeAccent>('emerald');
  const [gymAdminName, setGymAdminName] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const { setAccent } = usePreferences();

  const applySession = useCallback(
    (me: AuthMe) => {
      setUser(me.user);
      setGymName(me.gymName);
      setGymPhone(me.gymPhone);
      setGymTheme(me.gymTheme);
      setGymAdminName(me.gymAdminName);
      setAccent(me.gymTheme);
      setStatus('authenticated');
    },
    [setAccent],
  );

  const checkSession = useCallback(
    async (active?: () => boolean) => {
      setStatus('loading');
      setAuthError(null);
      try {
        const me = await api<AuthMe>('/auth/me', { timeoutMs: 8000 });
        if (active && !active()) return;
        applySession(me);
      } catch (error) {
        if (active && !active()) return;
        if (error instanceof ApiError && error.status === 401) {
          setUser(null);
          setStatus('unauthenticated');
          return;
        }
        setAuthError(getErrorMessage(error));
        setStatus('error');
      }
    },
    [applySession],
  );

  useEffect(() => {
    let mounted = true;
    void checkSession(() => mounted);
    return () => {
      mounted = false;
    };
  }, [checkSession]);

  useEffect(() => {
    const handleUnauthorized = () => {
      queryClient.clear();
      setUser(null);
      setStatus('unauthenticated');
    };
    window.addEventListener('auth:unauthorized', handleUnauthorized);
    return () => window.removeEventListener('auth:unauthorized', handleUnauthorized);
  }, [queryClient]);

  const login = useCallback(
    async (email: string, password: string) => {
      const result = await api<{ verificationRequired?: boolean }>('/auth/login', {
        method: 'POST',
        body: { email, password },
      });
      if (result.verificationRequired) return null;
      const me = await api<AuthMe>('/auth/me');
      applySession(me);
      return me.user;
    },
    [applySession],
  );

  const logout = useCallback(async () => {
    try {
      await api('/auth/logout', { method: 'POST' });
    } finally {
      queryClient.clear();
      setUser(null);
      setStatus('unauthenticated');
    }
  }, [queryClient]);

  const applyGymAppearance = useCallback(
    (appearance: { themeAccent: ThemeAccent; adminDisplayName: string }) => {
      setGymTheme(appearance.themeAccent);
      setGymAdminName(appearance.adminDisplayName);
      setAccent(appearance.themeAccent);
    },
    [setAccent],
  );

  const value = useMemo(
    () => ({
      status,
      user,
      gymName,
      gymPhone,
      gymTheme,
      gymAdminName,
      authError,
      retryAuth: checkSession,
      login,
      logout,
      applyGymAppearance,
    }),
    [
      status,
      user,
      gymName,
      gymPhone,
      gymTheme,
      gymAdminName,
      authError,
      checkSession,
      login,
      logout,
      applyGymAppearance,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth debe usarse dentro de AuthProvider');
  return context;
}
