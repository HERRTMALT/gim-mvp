import { useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { Bell, Building2, LogOut, ScrollText, Settings, ShieldCheck } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { cn } from '../lib/utils';
import { BrandLogo } from './Brand';
import { LegalLinks } from './LegalLinks';

type Gym = { id: number; status: string };

export function GeneralLayout() {
  const { user, logout } = useAuth();
  const [noticesOpen, setNoticesOpen] = useState(false);
  const gymsQuery = useQuery({ queryKey: ['general-gyms'], queryFn: () => api<{ gyms: Gym[] }>('/general/gyms'), staleTime: 30_000 });
  const gyms = gymsQuery.data?.gyms ?? [];
  const notices: Array<{ id: string; label: string }> = [];
  const suspended = gyms.filter((g) => g.status === 'suspended').length;
  const trials = gyms.filter((g) => g.status === 'trial').length;
  if (suspended > 0) notices.push({ id: 's', label: `${suspended} gimnasio(s) suspendido(s)` });
  if (trials > 0) notices.push({ id: 't', label: `${trials} gimnasio(s) en prueba` });

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200/80 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/85">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <Link to="/general" className="flex min-w-0 items-center gap-3 text-slate-900">
            <BrandLogo className="h-10 w-40 max-w-[200px] sm:h-11 sm:w-44" />
            <span className="hidden h-6 w-px bg-slate-200 sm:block" aria-hidden="true" />
            <div className="min-w-0">
              <span className="hidden rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-600 ring-1 ring-inset ring-slate-200 sm:inline-flex">
                <ShieldCheck className="mr-1 h-3 w-3" /> General
              </span>
              <p className="truncate text-[11px] font-medium tracking-wide text-slate-500 sm:mt-1">{user?.email}</p>
            </div>
          </Link>
          <div className="flex items-center gap-1">
            <div className="relative">
              <button type="button" aria-label="Avisos" onClick={() => setNoticesOpen((v) => !v)} className="relative inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-900">
                <Bell className="h-5 w-5" />
                {notices.length > 0 && <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-rose-500" />}
              </button>
              {noticesOpen && (
                <div className="absolute right-0 top-11 z-40 w-[min(18rem,calc(100vw-2rem))] rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
                  <p className="px-2 py-1 text-xs font-semibold uppercase tracking-wide text-slate-400">Avisos</p>
                  {notices.length === 0 ? <p className="px-2 py-3 text-sm text-slate-500">No hay avisos.</p> : (
                    <ul>{notices.map((n) => <li key={n.id} className="px-2 py-2 text-sm text-slate-700"><span className="mr-2 inline-block h-2 w-2 rounded-full bg-amber-400" />{n.label}</li>)}</ul>
                  )}
                </div>
              )}
            </div>
            <Link to="/general/ajustes" aria-label="Ajustes" className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-900">
              <Settings className="h-5 w-5" />
            </Link>
            <button type="button" onClick={() => void logout()} className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-slate-600 transition hover:bg-rose-50 hover:text-rose-700">
              <LogOut className="h-4 w-4" /> <span className="hidden sm:inline">Salir</span>
            </button>
          </div>
        </div>
      </header>
      <nav className="border-b border-slate-200/80 bg-white">
        <div className="mx-auto flex max-w-6xl items-center gap-1 px-4 sm:px-6">
          <NavLink
            to="/general"
            end
            className={({ isActive }) =>
              cn(
                'inline-flex h-11 items-center gap-2 border-b-2 px-3 text-sm font-medium transition',
                isActive
                  ? 'border-emerald-500 text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-900',
              )
            }
          >
            <Building2 className="h-4 w-4" /> Gimnasios
          </NavLink>
          <NavLink
            to="/general/auditoria"
            className={({ isActive }) =>
              cn(
                'inline-flex h-11 items-center gap-2 border-b-2 px-3 text-sm font-medium transition',
                isActive
                  ? 'border-emerald-500 text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-900',
              )
            }
          >
            <ScrollText className="h-4 w-4" /> Auditoría
          </NavLink>
        </div>
      </nav>
      <main className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        <Outlet />
      </main>

      <footer className="mx-auto w-full max-w-6xl px-4 pb-8 sm:px-6">
        <LegalLinks audience="gimnasios" className="text-xs text-slate-500" />
      </footer>
    </div>
  );
}
