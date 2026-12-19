import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ScrollText } from 'lucide-react';
import type { AuditLogListItem, GymUserAccount } from '../../shared/types';
import { api, getErrorMessage } from '../lib/api';
import { formatDate } from '../lib/utils';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  Field,
  Input,
  LoadingBlock,
  PageHeader,
  Select,
} from '../components/ui';

type AuditResponse = { items: AuditLogListItem[]; total: number; limit: number; offset: number };

const PAGE_SIZE = 50;

function formatWhen(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' });
}

function metaSummary(metadata: Record<string, unknown>): string {
  const entries = Object.entries(metadata).filter(([, v]) => v !== null && v !== undefined && v !== '');
  if (entries.length === 0) return '—';
  return entries.map(([k, v]) => `${k}: ${String(v)}`).join(' · ');
}

export function AuditPage() {
  const [action, setAction] = useState('');
  const [actorId, setActorId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [offset, setOffset] = useState(0);

  const params = useMemo(() => {
    const search = new URLSearchParams();
    if (action) search.set('action', action);
    if (actorId) search.set('actorId', actorId);
    if (from) search.set('from', from);
    if (to) search.set('to', to);
    search.set('limit', String(PAGE_SIZE));
    search.set('offset', String(offset));
    return search.toString();
  }, [action, actorId, from, to, offset]);

  const query = useQuery({
    queryKey: ['audit-logs', params],
    queryFn: () => api<AuditResponse>(`/gym/audit-logs?${params}`),
  });
  const actionsQuery = useQuery({
    queryKey: ['audit-actions'],
    queryFn: () => api<{ actions: string[] }>('/gym/audit-logs/actions'),
  });
  const usersQuery = useQuery({
    queryKey: ['gym-users'],
    queryFn: () => api<{ users: GymUserAccount[] }>('/gym/users'),
  });

  const data = query.data;
  const items = data?.items ?? [];
  const total = data?.total ?? 0;
  const page = Math.floor(offset / PAGE_SIZE) + 1;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  function resetFilters() {
    setAction('');
    setActorId('');
    setFrom('');
    setTo('');
    setOffset(0);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Auditoría"
        description="Registro de acciones administrativas del gimnasio. Solo lectura."
      />

      {query.error && (
        <Alert variant="danger" title="No pudimos cargar la auditoría">
          {getErrorMessage(query.error)}
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Filtros</CardTitle>
        </CardHeader>
        <CardContent className="pt-4">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            <Field label="Acción">
              <Select value={action} onChange={(e) => { setAction(e.target.value); setOffset(0); }}>
                <option value="">Todas</option>
                {(actionsQuery.data?.actions ?? []).map((item) => (
                  <option key={item} value={item}>{item}</option>
                ))}
              </Select>
            </Field>
            <Field label="Actor">
              <Select value={actorId} onChange={(e) => { setActorId(e.target.value); setOffset(0); }}>
                <option value="">Todos</option>
                {(usersQuery.data?.users ?? []).map((user) => (
                  <option key={user.id} value={user.id}>{user.lastName}, {user.firstName}</option>
                ))}
              </Select>
            </Field>
            <Field label="Desde">
              <Input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setOffset(0); }} />
            </Field>
            <Field label="Hasta">
              <Input type="date" value={to} onChange={(e) => { setTo(e.target.value); setOffset(0); }} />
            </Field>
            <div className="flex items-end">
              <Button variant="outline" onClick={resetFilters}>Limpiar</Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex-row items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ScrollText className="h-5 w-5 text-emerald-600" />
            <CardTitle>Eventos</CardTitle>
          </div>
          <Badge variant="neutral">{total} total</Badge>
        </CardHeader>
        <CardContent className="pt-4">
          {query.isLoading ? (
            <LoadingBlock label="Cargando auditoría…" />
          ) : items.length === 0 ? (
            <EmptyState
              icon={ScrollText}
              title="No hay eventos"
              description="Cuando haya acciones administrativas, van a aparecer acá."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                    <th className="py-2 pr-3">Fecha</th>
                    <th className="py-2 pr-3">Acción</th>
                    <th className="py-2 pr-3">Actor</th>
                    <th className="py-2 pr-3">Entidad</th>
                    <th className="py-2">Detalle</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {items.map((item) => (
                    <tr key={item.id} className="align-top">
                      <td className="whitespace-nowrap py-3 pr-3 text-slate-600">{formatWhen(item.createdAt)}</td>
                      <td className="py-3 pr-3">
                        <span className="rounded bg-slate-100 px-2 py-1 font-mono text-xs text-slate-700">{item.action}</span>
                      </td>
                      <td className="py-3 pr-3 text-slate-700">{item.actorEmail ?? (item.actorId ? `#${item.actorId}` : 'Sistema')}</td>
                      <td className="whitespace-nowrap py-3 pr-3 text-slate-500">
                        {item.entityType || '—'}{item.entityId ? ` #${item.entityId}` : ''}
                      </td>
                      <td className="py-3 text-xs text-slate-500">{metaSummary(item.metadata)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {total > PAGE_SIZE && (
            <div className="mt-4 flex items-center justify-between gap-3 border-t border-slate-100 pt-4">
              <p className="text-sm text-slate-500">Página {page} de {pages}</p>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}>
                  Anterior
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={offset + PAGE_SIZE >= total}
                  onClick={() => setOffset(offset + PAGE_SIZE)}
                >
                  Siguiente
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
