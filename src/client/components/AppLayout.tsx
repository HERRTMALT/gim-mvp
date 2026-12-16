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
import { BrandMark } from './Brand';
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

function SidebarBrand({ gymName }: { gymName: string }) {
  return (
    <Link to="/" className="group flex min-w-0 items-center gap-3">
      <BrandMark size="md" tone="light" className="transition group-hover:ring-emerald-500/40" />
      <div className="min-w-0">
        <p className="truncate text-base font-extrabold uppercase tracking-[0.14em] leading-tight text-slate-900">
          Herrt <span className="text-emerald-600">Fit</span>
        </p>
        <p className="truncate text-xs font-medium tracking-wide text-slate-500 mt-0.5">{gymName}</p>
      </div>
    </Link>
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
        'no-scrollbar flex items-center gap-1 overflow-x-auto py-2.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden',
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
                'inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md px-3 text-xs font-semibold whitespace-nowrap transition',
                isActive
                  ? 'bg-slate-900 text-white shadow-sm'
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
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-72 flex-col border-r border-slate-800 bg-slate-950 lg:flex xl:w-[19rem]">
        <div className="border-b border-white/10 px-6 py-6">
          <SidebarBrand gymName={gymName} />
        </div>
        <div className="flex-1 overflow-y-auto px-4 py-5">
          <nav className="space-y-1">
            <p className="px-3 pb-2 pt-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">
              Gestión
            </p>
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    cn(
                      'group flex items-center gap-3 rounded-lg px-3 py-2.5 text-[14px] font-medium transition',
                      isActive
                        ? 'bg-white/10 text-white ring-1 ring-inset ring-white/10'
                        : 'text-slate-400 hover:bg-white/5 hover:text-white',
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      <Icon className={cn('h-[18px] w-[18px] shrink-0', isActive ? 'text-emerald-400' : 'text-slate-500 group-hover:text-slate-300')} />
                      <span className="truncate">{item.label}</span>
                    </>
                  )}
                </NavLink>
              );
            })}
          </nav>
          <div className="mt-8 rounded-xl border border-white/10 bg-white/[0.04] p-4">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-emerald-400">Acción rápida</p>
            <p className="mt-2 text-sm font-semibold text-white">Alta de un socio</p>
            <p className="mt-1 text-xs leading-relaxed text-slate-400">
              Registrá datos, cuota y rutina desde el mismo perfil.
            </p>
            <Link
              to="/socios/nuevo"
              className="mt-4 flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-emerald-500 px-3 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400"
            >
              <Plus className="h-4 w-4" /> Nuevo socio
            </Link>
          </div>
        </div>
        <div className="border-t border-white/10 p-4">
          <button
            type="button"
            onClick={() => setLogoutOpen(true)}
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-slate-400 transition hover:bg-white/5 hover:text-rose-300"
          >
            <LogOut className="h-5 w-5" />
            Cerrar sesión
          </button>
        </div>
      </aside>

      <div className="lg:pl-72 xl:pl-[19rem]">
        <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/85">
          <div className={cn(pageWidth, pagePadding, 'flex h-16 items-center justify-between gap-3')}>
            <Link to="/" aria-label="Ir al panel" className="flex min-w-0 items-center gap-2.5 lg:hidden">
              <BrandMark size="sm" tone="light" />
              <div className="min-w-0">
                <p className="truncate text-sm font-extrabold uppercase tracking-[0.12em] leading-tight text-slate-900">
                  Herrt <span className="text-emerald-600">Fit</span>
                </p>
                <p className="truncate text-[11px] font-medium text-slate-500">{gymName}</p>
              </div>
            </Link>
            <div className="hidden min-w-0 items-center gap-3 lg:flex">
              <span className="h-5 w-px bg-slate-200" aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-400">Panel de gestión</p>
                <p className="truncate text-sm font-medium text-slate-700">{gymName}</p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <MemberSearch />
              <NoticesBell notices={notices} />
            </div>
          </div>
          <div className="border-t border-slate-100 lg:hidden">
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
