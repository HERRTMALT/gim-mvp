import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { CalendarCheck, CalendarDays, Building2, LayoutDashboard, LogOut, Settings } from 'lucide-react';
import type { Member, Routine, RoutineListItem } from '../../shared/types';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useOnlineStatus } from '../lib/use-offline';
import { cn } from '../lib/utils';
import { BrandLogo } from './Brand';
import { LegalLinks } from './LegalLinks';
import { OfflineBanner } from './OfflineBanner';

function useMemberOfflinePrefetch() {
  const { user, offline } = useAuth();
  const online = useOnlineStatus();
  const queryClient = useQueryClient();

  useEffect(() => {
    if (user?.role !== 'member' || user.gymId === null || offline || !online) return;
    void (async () => {
      try {
        const [, routines] = await Promise.all([
          queryClient.fetchQuery({
            queryKey: ['me-profile'],
            queryFn: () => api<{ profile: Member }>('/me/profile'),
          }),
          queryClient.fetchQuery({
            queryKey: ['me-routines'],
            queryFn: () => api<{ routines: RoutineListItem[] }>('/me/routines'),
          }),
        ]);
        const current = routines.routines[0];
        if (current) {
          await queryClient.fetchQuery({
            queryKey: ['me-routine', String(current.id)],
            queryFn: () => api<{ routine: Routine }>(`/me/routines/${current.id}`),
          });
        }
      } catch {
        // Sin red: se conserva lo que ya esté guardado.
      }
    })();
  }, [user?.id, user?.role, user?.gymId, offline, online, queryClient]);
}

export function MemberLayout() {
  const { gymName, user, logout } = useAuth();
  const [loggingOut, setLoggingOut] = useState(false);
  const hasGym = Boolean(user?.gymId);
  useMemberOfflinePrefetch();

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200/80 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/85">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link to={hasGym ? '/portal' : '/portal/elegir-gimnasio'} className="flex min-w-0 items-center gap-3 text-slate-900">
            <BrandLogo className="h-10 w-40 max-w-[200px] sm:h-11 sm:w-44" />
            <span className="hidden h-6 w-px bg-slate-200 sm:block" aria-hidden="true" />
            <p className="hidden truncate text-xs font-medium tracking-wide text-slate-500 sm:block">
              {hasGym ? gymName : 'Cuenta de socio'}
            </p>
          </Link>

          <div className="flex items-center gap-1">
            {hasGym ? (
              <>
                <NavLink to="/portal" end className={({ isActive }) => cn('hidden items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition sm:flex', isActive ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900')}>
                  <LayoutDashboard className="h-4 w-4" /> Mis rutinas
                </NavLink>
                <NavLink to="/portal/entrenamiento" className={({ isActive }) => cn('hidden items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition sm:flex', isActive ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900')}>
                  <CalendarCheck className="h-4 w-4" /> Entrenamiento
                </NavLink>
                <NavLink to="/portal/eventos" className={({ isActive }) => cn('hidden items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition sm:flex', isActive ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900')}>
                  <CalendarDays className="h-4 w-4" /> Eventos
                </NavLink>
              </>
            ) : (
              <NavLink to="/portal/elegir-gimnasio" className={({ isActive }) => cn('hidden items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition sm:flex', isActive ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900')}>
                <Building2 className="h-4 w-4" /> Elegir gimnasio
              </NavLink>
            )}
            <NavLink to="/portal/ajustes" className={({ isActive }) => cn('hidden items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition sm:flex', isActive ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900')}>
              <Settings className="h-4 w-4" /> Ajustes
            </NavLink>
            <button type="button" disabled={loggingOut} onClick={async () => { setLoggingOut(true); try { await logout(); } catch { setLoggingOut(false); } }} className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-slate-600 transition hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50">
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">{loggingOut ? 'Saliendo…' : 'Salir'}</span>
            </button>
          </div>
        </div>
        <nav className="mx-auto flex max-w-5xl gap-1 overflow-x-auto px-4 pb-2 sm:hidden">
          {[
            ...(hasGym
              ? [
                  { to: '/portal', label: 'Rutinas', end: true, icon: LayoutDashboard },
                  { to: '/portal/entrenamiento', label: 'Entrenamiento', end: false, icon: CalendarCheck },
                  { to: '/portal/eventos', label: 'Eventos', end: false, icon: CalendarDays },
                ]
              : [{ to: '/portal/elegir-gimnasio', label: 'Elegir gimnasio', end: false, icon: Building2 }]),
            { to: '/portal/ajustes', label: 'Ajustes', end: false, icon: Settings },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => cn('inline-flex shrink-0 items-center gap-1.5 rounded-md px-3 py-2 text-xs font-semibold transition', isActive ? 'bg-slate-900 text-white' : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900')}>
                <Icon className="h-4 w-4" />{item.label}
              </NavLink>
            );
          })}
        </nav>
      </header>

      <OfflineBanner />

      {user?.email && (
        <div className="border-b border-slate-200 bg-white/60">
          <div className="mx-auto max-w-5xl px-4 py-2 text-xs text-slate-500 sm:px-6">
            <p className="truncate">Sesión de {user.email}</p>
          </div>
        </div>
      )}

      <main className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
        <Outlet />
      </main>

      <footer className="mx-auto w-full max-w-5xl px-4 pb-8 sm:px-6">
        <LegalLinks audience="socios" className="text-xs text-slate-500" />
      </footer>
    </div>
  );
}
