import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Bell, Search, X } from 'lucide-react';
import type { DashboardData, MemberListItem } from '../../shared/types';
import { api } from '../lib/api';
import { cn, fullName } from '../lib/utils';

type Notice = { id: string; label: string; to: string; tone?: 'warn' | 'danger' };

function useDebounced<T>(value: T, delay = 250) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = window.setTimeout(() => setV(value), delay);
    return () => window.clearTimeout(t);
  }, [value, delay]);
  return v;
}

export function MemberSearch({ className }: { className?: string }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const dq = useDebounced(q.trim());
  const navigate = useNavigate();
  const location = useLocation();
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => { setOpen(false); setQ(''); }, [location.pathname, location.search]);
  useEffect(() => {
    const onDoc = (e: MouseEvent) => { if (!boxRef.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  const { data } = useQuery({
    queryKey: ['member-search', dq],
    queryFn: () => api<{ members: MemberListItem[] }>(`/members?q=${encodeURIComponent(dq)}`),
    enabled: dq.length >= 2,
    staleTime: 10_000,
  });
  const members = (data?.members ?? []).slice(0, 6);

  const submit = () => {
    const next = q.trim();
    if (!next) return;
    navigate(`/socios?q=${encodeURIComponent(next)}`);
    setOpen(false);
  };

  return (
    <div ref={boxRef} className={cn('relative', className)}>
      <div className="hidden items-center md:flex">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={q}
            onChange={(e) => { setQ(e.target.value); setOpen(true); }}
            onFocus={() => setOpen(true)}
            onKeyDown={(e) => { if (e.key === 'Enter') submit(); if (e.key === 'Escape') setOpen(false); }}
            placeholder="Buscar socio…"
            aria-label="Buscar socio"
            className="h-9 w-56 rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-8 text-sm text-slate-900 outline-none transition focus:w-72 focus:border-emerald-500 focus:bg-white focus:ring-2 focus:ring-emerald-500/20"
          />
          {q && (
            <button type="button" aria-label="Limpiar" onClick={() => { setQ(''); setOpen(false); }} className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-600">
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      <button type="button" aria-label="Buscar socio" onClick={() => setOpen((v) => !v)} className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 md:hidden">
        <Search className="h-5 w-5" />
      </button>

      {open && (
        <div className={cn('absolute right-0 top-11 z-40 w-[min(20rem,calc(100vw-2rem))] rounded-xl border border-slate-200 bg-white p-2 shadow-lg', 'md:left-0 md:right-auto')}>
          <div className="md:hidden">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                autoFocus
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') submit(); if (e.key === 'Escape') setOpen(false); }}
                placeholder="Nombre, DNI o teléfono…"
                aria-label="Buscar socio"
                className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 text-sm outline-none focus:border-emerald-500 focus:bg-white"
              />
            </div>
          </div>
          {dq.length >= 2 ? (
            members.length > 0 ? (
              <ul className="mt-2 space-y-0.5">
                {members.map((m) => (
                  <li key={m.id}>
                    <Link to={`/socios/${m.id}`} className="block rounded-lg px-2 py-2 text-sm hover:bg-slate-50">
                      <p className="truncate font-medium text-slate-800">{fullName(m)}</p>
                      <p className="truncate text-xs text-slate-500">{m.phone ?? m.dni ?? 'Sin contacto'}</p>
                    </Link>
                  </li>
                ))}
                <li>
                  <button type="button" onClick={submit} className="block w-full rounded-lg px-2 py-2 text-left text-xs font-medium text-emerald-700 hover:bg-emerald-50">
                    Ver todos los resultados
                  </button>
                </li>
              </ul>
            ) : <p className="px-2 py-3 text-sm text-slate-500">Sin resultados.</p>
          ) : <p className="px-2 py-3 text-xs text-slate-500 md:hidden">Escribí al menos 2 letras.</p>}
        </div>
      )}
    </div>
  );
}

export function NoticesBell({ notices, label = 'Notificaciones' }: { notices: Notice[]; label?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onDoc = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  return (
    <div ref={ref} className="relative">
      <button type="button" aria-label={label} onClick={() => setOpen((v) => !v)} className="relative inline-flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-100 hover:text-slate-900">
        <Bell className="h-5 w-5" />
        {notices.length > 0 && <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-rose-500" />}
      </button>
      {open && (
        <div className="absolute right-0 top-11 z-40 w-[min(20rem,calc(100vw-2rem))] rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
          <p className="px-2 py-1 text-xs font-semibold uppercase tracking-wide text-slate-400">Avisos</p>
          {notices.length === 0 ? (
            <p className="px-2 py-3 text-sm text-slate-500">No hay avisos.</p>
          ) : (
            <ul className="space-y-0.5">
              {notices.map((n) => (
                <li key={n.id}>
                  <Link to={n.to} onClick={() => setOpen(false)} className="block rounded-lg px-2 py-2 text-sm text-slate-700 hover:bg-slate-50">
                    <span className={cn('mr-2 inline-block h-2 w-2 rounded-full', n.tone === 'danger' ? 'bg-rose-500' : 'bg-amber-400')} />
                    {n.label}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

export function useAdminNotices() {
  const { data } = useQuery({ queryKey: ['dashboard'], queryFn: () => api<DashboardData>('/dashboard'), staleTime: 30_000 });
  return useMemo<Notice[]>(() => {
    if (!data) return [];
    const out: Notice[] = [];
    if (data.expiringSoon > 0) out.push({ id: 'expiring', label: `${data.expiringSoon} cuota(s) vencen en 7 días`, to: '/', tone: 'warn' });
    if (data.withoutMembership > 0) out.push({ id: 'nomembership', label: `${data.withoutMembership} socio(s) activo(s) sin cuota`, to: '/socios?estado=sin-cuota', tone: 'danger' });
    return out;
  }, [data]);
}
