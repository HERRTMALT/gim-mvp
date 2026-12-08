import { useRef, useState, type TouchEvent as ReactTouchEvent } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  CalendarDays,
  CreditCard,
  Dumbbell,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Plus,
  UserCog,
  Users,
} from 'lucide-react';
import { useAuth } from '../lib/auth';
import { cn } from '../lib/utils';
import { LogoutConfirm } from './LogoutConfirm';

const NAV_ITEMS = [
  { to: '/', label: 'Panel', shortLabel: 'Panel', icon: LayoutDashboard, end: true },
  { to: '/socios', label: 'Socios', shortLabel: 'Socios', icon: Users, end: false },
  { to: '/planes', label: 'Planes y precios', shortLabel: 'Planes', icon: CreditCard, end: false },
  { to: '/eventos', label: 'Eventos', shortLabel: 'Eventos', icon: CalendarDays, end: false },
  { to: '/cuentas', label: 'Cuentas de socios', shortLabel: 'Cuentas', icon: UserCog, end: false },
  { to: '/portal-socios', label: 'Portal de socios', shortLabel: 'Portal', icon: KeyRound, end: false },
];

// Rutas entre las que se puede deslizar (los paneles principales).
const SWIPE_ROUTES = NAV_ITEMS.map((item) => item.to);
const SWIPE_THRESHOLD = 70;

function LogoIcon({ compact = false }: { compact?: boolean }) {
  return (
    <div
      className={cn(
        'flex shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm',
        compact ? 'h-9 w-9' : 'h-10 w-10',
      )}
    >
      <Dumbbell className={compact ? 'h-4 w-4' : 'h-5 w-5'} />
    </div>
  );
}

function Brand({ gymName }: { gymName: string }) {
  return (
    <Link to="/" className="flex min-w-0 items-center gap-3">
      <LogoIcon />
      <div className="min-w-0">
        <p className="truncate text-lg font-bold leading-tight text-slate-900">{gymName}</p>
        <p className="text-sm font-medium text-slate-500">Panel de gestión</p>
      </div>
    </Link>
  );
}

function Navigation() {
  return (
    <nav className="space-y-1">
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-3 rounded-xl px-3.5 py-3 text-[15px] font-medium transition',
                isActive
                  ? 'bg-emerald-50 text-emerald-700'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
              )
            }
          >
            <Icon className="h-5 w-5 shrink-0" />
            {item.label}
          </NavLink>
        );
      })}
    </nav>
  );
}

function MobileNavigation() {
  return (
    <nav className="no-scrollbar flex items-center gap-1 overflow-x-auto px-3 py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) =>
              cn(
                'inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold whitespace-nowrap transition',
                isActive
                  ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 ring-inset'
                  : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900',
              )
            }
          >
            <Icon className="h-4 w-4 shrink-0" />
            {item.shortLabel}
          </NavLink>
        );
      })}
    </nav>
  );
}

function isHorizontallyScrollable(target: EventTarget | null): boolean {
  let node = target instanceof Element ? target : null;
  while (node && node !== document.body) {
    const style = window.getComputedStyle(node);
    const scrollsX = style.overflowX === 'auto' || style.overflowX === 'scroll';
    if (scrollsX && node.scrollWidth > node.clientWidth + 1) return true;
    node = node.parentElement;
  }
  return false;
}

// Cambia de panel al deslizar horizontalmente sobre el contenido. Solo se
// activa en los paneles principales y se ignora si el gesto empieza en un
// control de formulario o en un contenedor con scroll horizontal.
function useSwipeNavigation(pathname: string, navigate: (to: string) => void) {
  const start = useRef<{ x: number; y: number } | null>(null);
  const ignore = useRef(false);

  const onTouchStart = (event: ReactTouchEvent<HTMLElement>) => {
    if (event.touches.length !== 1) {
      start.current = null;
      return;
    }
    const touch = event.touches[0];
    const target = event.target;
    ignore.current =
      (target instanceof Element &&
        target.closest('input, textarea, select, [contenteditable="true"]') !== null) ||
      isHorizontallyScrollable(target);
    start.current = { x: touch.clientX, y: touch.clientY };
  };

  const onTouchEnd = (event: ReactTouchEvent<HTMLElement>) => {
    const origin = start.current;
    start.current = null;
    if (!origin || ignore.current) return;
    const touch = event.changedTouches[0];
    if (!touch) return;
    const dx = touch.clientX - origin.x;
    const dy = touch.clientY - origin.y;
    if (Math.abs(dx) < SWIPE_THRESHOLD || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    const currentIndex = SWIPE_ROUTES.indexOf(pathname);
    if (currentIndex === -1) return;
    const next = SWIPE_ROUTES[currentIndex + (dx < 0 ? 1 : -1)];
    if (next) navigate(next);
  };

  return { onTouchStart, onTouchEnd };
}

export function AppLayout() {
  const { gymName } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [logoutOpen, setLogoutOpen] = useState(false);
  const swipeHandlers = useSwipeNavigation(location.pathname, navigate);

  return (
    <div className="min-h-screen bg-slate-50">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-72 flex-col border-r border-slate-200 bg-white lg:flex xl:w-[19rem]">
        <div className="px-6 py-6">
          <Brand gymName={gymName} />
        </div>
        <div className="flex-1 overflow-y-auto px-4 pb-4">
          <Navigation />
          <div className="mt-6 rounded-2xl bg-slate-50 p-4">
            <p className="text-sm font-semibold text-slate-800">¿Alta de un socio?</p>
            <p className="mt-1 text-sm leading-relaxed text-slate-500">
              Registrá sus datos, su cuota y generá la rutina desde el mismo perfil.
            </p>
            <Link
              to="/socios/nuevo"
              className="mt-3 flex h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700"
            >
              <Plus className="h-4 w-4" /> Nuevo socio
            </Link>
          </div>
        </div>
        <div className="border-t border-slate-200 p-4">
          <button
            type="button"
            onClick={() => setLogoutOpen(true)}
            className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-slate-600 transition hover:bg-rose-50 hover:text-rose-700"
          >
            <LogOut className="h-5 w-5" />
            Cerrar sesión
          </button>
        </div>
      </aside>

      <div className="lg:pl-72 xl:pl-[19rem]">
        <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur lg:hidden">
          <div className="flex h-14 items-center justify-between gap-3 px-3 sm:px-4">
            <Link to="/" aria-label="Ir al panel" className="flex min-w-0 items-center gap-2.5">
              <LogoIcon compact />
              <div className="min-w-0">
                <p className="truncate text-sm font-bold leading-tight text-slate-900">{gymName}</p>
                <p className="truncate text-[11px] font-medium text-slate-500">Panel de gestión</p>
              </div>
            </Link>
            <div className="flex shrink-0 items-center gap-1">
              <Link
                to="/socios/nuevo"
                aria-label="Nuevo socio"
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm transition hover:bg-emerald-700"
              >
                <Plus className="h-4 w-4" />
              </Link>
              <button
                type="button"
                onClick={() => setLogoutOpen(true)}
                aria-label="Cerrar sesión"
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 transition hover:bg-rose-50 hover:text-rose-700"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </div>
          <MobileNavigation />
        </header>

        <main
          {...swipeHandlers}
          className="mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-6 sm:py-8 xl:max-w-[1560px] 2xl:max-w-[1760px] 2xl:px-10 2xl:py-10"
        >
          <Outlet />
        </main>
      </div>

      <LogoutConfirm open={logoutOpen} onClose={() => setLogoutOpen(false)} />
    </div>
  );
}
