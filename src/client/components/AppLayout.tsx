import { useEffect, useRef, useState, type TouchEvent as ReactTouchEvent } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  CalendarDays,
  CreditCard,
  Database,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Plus,
  Settings,
  UserCog,
  Users,
} from 'lucide-react';
import { useAuth } from '../lib/auth';
import { cn } from '../lib/utils';
import { LogoutConfirm } from './LogoutConfirm';
import { MemberSearch, NoticesBell, useAdminNotices } from './HeaderTools';

const NAV_ITEMS = [
  { to: '/', label: 'Panel', shortLabel: 'Panel', icon: LayoutDashboard, end: true },
  { to: '/socios', label: 'Socios', shortLabel: 'Socios', icon: Users, end: false },
  { to: '/planes', label: 'Planes y precios', shortLabel: 'Planes', icon: CreditCard, end: false },
  { to: '/eventos', label: 'Eventos', shortLabel: 'Eventos', icon: CalendarDays, end: false },
  { to: '/datos', label: 'Importar / exportar', shortLabel: 'Datos', icon: Database, end: false },
  { to: '/cuentas', label: 'Cuentas de socios', shortLabel: 'Cuentas', icon: UserCog, end: false },
  { to: '/portal-socios', label: 'Portal de socios', shortLabel: 'Portal', icon: KeyRound, end: false },
  { to: '/ajustes', label: 'Ajustes', shortLabel: 'Ajustes', icon: Settings, end: false },
];

// Rutas entre las que se puede deslizar (los paneles principales).
const SWIPE_ROUTES = NAV_ITEMS.map((item) => item.to);
const SWIPE_THRESHOLD = 70;

// El header y el contenido comparten ancho y padding para que la búsqueda y
// las notificaciones queden alineadas con la página, también en pantallas anchas.
const pageWidth = 'mx-auto w-full max-w-[1400px] xl:max-w-[1560px] 2xl:max-w-[1760px]';
const pagePadding = 'px-4 sm:px-6 2xl:px-10';

function LogoIcon({ compact = false }: { compact?: boolean }) {
  return (
    <div
      className={cn(
        'flex shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm font-black tracking-tight',
        compact ? 'h-9 w-9 text-[11px]' : 'h-10 w-10 text-xs',
      )}
      aria-hidden="true"
    >
      HF
    </div>
  );
}

function Brand({ gymName }: { gymName: string }) {
  return (
    <Link to="/" className="flex min-w-0 items-center gap-3">
      <LogoIcon />
      <div className="min-w-0">
        <p className="truncate text-lg font-bold leading-tight text-slate-900">
          Herrt <span className="text-emerald-600">Fit</span>
        </p>
        <p className="truncate text-sm font-medium text-slate-500">{gymName}</p>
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
  const { pathname } = useLocation();
  const navRef = useRef<HTMLElement>(null);

  // Al entrar directo a una sección, el tab activo puede quedar fuera del
  // scroll horizontal: lo centramos para que siempre se vea dónde estás.
  useEffect(() => {
    const nav = navRef.current;
    const active = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !active) return;
    const navRect = nav.getBoundingClientRect();
    const itemRect = active.getBoundingClientRect();
    nav.scrollLeft += itemRect.left - navRect.left - (navRect.width - itemRect.width) / 2;
  }, [pathname]);

  return (
    <nav
      ref={navRef}
      className={cn(
        'no-scrollbar flex items-center gap-1 overflow-x-auto py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden',
        pagePadding,
      )}
    >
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
  const notices = useAdminNotices();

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
        <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
          <div className={cn(pageWidth, pagePadding, 'flex h-14 items-center justify-between gap-3')}>
            <Link to="/" aria-label="Ir al panel" className="flex min-w-0 items-center gap-2.5 lg:hidden">
              <LogoIcon compact />
              <div className="min-w-0">
                <p className="truncate text-sm font-bold leading-tight text-slate-900">{gymName}</p>
                <p className="truncate text-[11px] font-medium text-slate-500">Panel de gestión</p>
              </div>
            </Link>
            <div className="hidden lg:block" />
            <div className="flex items-center gap-1">
              <MemberSearch />
              <NoticesBell notices={notices} />
            </div>
          </div>
          <div className="lg:hidden">
            <MobileNavigation />
          </div>
        </header>

        <main
          {...swipeHandlers}
          className={cn(pageWidth, pagePadding, 'py-6 sm:py-8 2xl:py-10')}
        >
          <Outlet />
        </main>
      </div>

      <LogoutConfirm open={logoutOpen} onClose={() => setLogoutOpen(false)} />
    </div>
  );
}
