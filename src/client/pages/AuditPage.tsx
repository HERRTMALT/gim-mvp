import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ScrollText } from 'lucide-react';
import type { AuditActor, AuditLogListItem } from '../../shared/types';
import { api, getErrorMessage } from '../lib/api';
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
  Pagination,
  Select,
} from '../components/ui';

type AuditResponse = { items: AuditLogListItem[]; total: number; limit: number; offset: number };
type Gym = { id: number; name: string };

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
  const [gymId, setGymId] = useState('');
  const [action, setAction] = useState('');
  const [actorId, setActorId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [offset, setOffset] = useState(0);
  const [limit, setLimit] = useState(50);

  // El filtro de gimnasio también acota las opciones de acción y actor.
  const scope = useMemo(() => {
    const search = new URLSearchParams();
    if (gymId) search.set('gymId', gymId);
    return search.toString();
  }, [gymId]);

  const params = useMemo(() => {
    const search = new URLSearchParams();
    if (gymId) search.set('gymId', gymId);
    if (action) search.set('action', action);
    if (actorId) search.set('actorId', actorId);
    if (from) search.set('from', from);
    if (to) search.set('to', to);
    search.set('limit', String(limit));
    search.set('offset', String(offset));
    return search.toString();
  }, [gymId, action, actorId, from, to, limit, offset]);

  const query = useQuery({
    queryKey: ['audit-logs', params],
    queryFn: () => api<AuditResponse>(`/general/audit-logs?${params}`),
  });
  const actionsQuery = useQuery({
    queryKey: ['audit-actions', scope],
    queryFn: () => api<{ actions: string[] }>(`/general/audit-logs/actions?${scope}`),
  });
  const actorsQuery = useQuery({
    queryKey: ['audit-actors', scope],
    queryFn: () => api<{ actors: AuditActor[] }>(`/general/audit-logs/actors?${scope}`),
  });
  const gymsQuery = useQuery({
    queryKey: ['general-gyms'],
    queryFn: () => api<{ gyms: Gym[] }>('/general/gyms'),
    staleTime: 30_000,
  });

  const data = query.data;
  const items = data?.items ?? [];
  const total = data?.total ?? 0;

  function resetFilters() {
    setGymId('');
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
        description="Registro de acciones de la plataforma y de todos los gimnasios. Solo lectura."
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
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <Field label="Gimnasio">
              <Select value={gymId} onChange={(e) => { setGymId(e.target.value); setAction(''); setActorId(''); setOffset(0); }}>
                <option value="">Todos</option>
                {(gymsQuery.data?.gyms ?? []).map((gym) => (
                  <option key={gym.id} value={gym.id}>{gym.name}</option>
                ))}
              </Select>
            </Field>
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
                {(actorsQuery.data?.actors ?? []).map((actor) => (
                  <option key={actor.id} value={actor.id}>{actor.email}</option>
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
              <table className="w-full min-w-[900px] text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                    <th className="py-2 pr-3">Fecha</th>
                    <th className="py-2 pr-3">Gimnasio</th>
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
                      <td className="py-3 pr-3 text-slate-700">{item.gymName ?? 'Plataforma'}</td>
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

          <Pagination
            total={total}
            limit={limit}
            offset={offset}
            onChange={setOffset}
            onLimitChange={(next) => { setLimit(next); setOffset(0); }}
          />
        </CardContent>
      </Card>
    </div>
  );
}
