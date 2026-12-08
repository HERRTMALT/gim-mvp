import { Link, NavLink, Outlet } from 'react-router-dom';
import { CalendarCheck, CalendarDays, Dumbbell, LayoutDashboard, LogOut } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { cn } from '../lib/utils';

export function MemberLayout() {
  const { gymName, user, logout } = useAuth();

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link to="/portal" className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm">
              <Dumbbell className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="truncate font-bold leading-tight text-slate-900">{gymName}</p>
              <p className="text-xs text-slate-500">Portal del socio</p>
            </div>
          </Link>

          <div className="flex items-center gap-2">
            <NavLink
              to="/portal"
              end
              className={({ isActive }) =>
                cn(
                  'hidden items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium transition sm:flex',
                  isActive
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'text-slate-600 hover:bg-slate-100',
                )
              }
            >
              <LayoutDashboard className="h-4 w-4" /> Mis rutinas
            </NavLink>
            <NavLink
              to="/portal/entrenamiento"
              className={({ isActive }) =>
                cn(
                  'hidden items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium transition sm:flex',
                  isActive
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'text-slate-600 hover:bg-slate-100',
                )
              }
            >
              <CalendarCheck className="h-4 w-4" /> Entrenamiento
            </NavLink>
            <NavLink
              to="/portal/eventos"
              className={({ isActive }) =>
                cn(
                  'hidden items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium transition sm:flex',
                  isActive
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'text-slate-600 hover:bg-slate-100',
                )
              }
            >
              <CalendarDays className="h-4 w-4" /> Eventos
            </NavLink>
            <button
              type="button"
              onClick={() => void logout()}
              className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-slate-600 transition hover:bg-rose-50 hover:text-rose-700"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">Salir</span>
            </button>
          </div>
        </div>
      </header>

      {user?.email && (
        <div className="border-b border-slate-200 bg-white/60">
          <div className="mx-auto max-w-5xl px-4 py-2 text-xs text-slate-500 sm:px-6">
            Sesión de {user.email}
          </div>
        </div>
      )}

      <main className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
        <Outlet />
      </main>
    </div>
  );
}
