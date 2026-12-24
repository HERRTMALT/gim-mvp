import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, CalendarDays } from 'lucide-react';
import type { Routine } from '../../shared/types';
import { api, getErrorMessage } from '../lib/api';
import { useOfflineMode } from '../lib/use-offline';
import { formatDate } from '../lib/utils';
import { RoutinePlanView, RoutineSummary } from '../components/RoutinePlanView';
import { Alert, Badge, LoadingBlock, PageHeader } from '../components/ui';

export function MemberRoutinePage() {
  const { id } = useParams<{ id: string }>();
  const offline = useOfflineMode();
  const routineQuery = useQuery({
    queryKey: ['me-routine', id],
    queryFn: () => api<{ routine: Routine }>(`/me/routines/${id}`),
    enabled: Boolean(id),
  });

  if (!routineQuery.data && routineQuery.isLoading) return <LoadingBlock label="Cargando rutina…" />;

  if (!routineQuery.data) {
    return (
      <div className="space-y-4">
        <Link to="/portal" className="inline-flex items-center gap-1 text-sm font-medium text-slate-500 hover:text-slate-800">
          <ArrowLeft className="h-4 w-4" /> Volver al portal
        </Link>
        <Alert variant="danger" title="No pudimos cargar la rutina">
          {offline
            ? 'Sin conexión y esta rutina no está guardada en este dispositivo.'
            : getErrorMessage(routineQuery.error)}
        </Alert>
      </div>
    );
  }

  const { routine } = routineQuery.data;

  return (
    <div className="space-y-6">
      <div>
        <Link
          to="/portal"
          className="mb-3 inline-flex items-center gap-1 text-sm font-medium text-slate-500 hover:text-slate-800"
        >
          <ArrowLeft className="h-4 w-4" /> Volver al portal
        </Link>
        <PageHeader
          title={`Rutina v${routine.version}`}
          description={
            <span className="inline-flex flex-wrap items-center gap-2">
              <CalendarDays className="h-3.5 w-3.5" />
              {routine.plan.summary.daysPerWeek} días / semana · actualizada{' '}
              {formatDate(routine.createdAt)}
            </span>
          }
          actions={<Badge variant="success">Plan semanal</Badge>}
        />
      </div>

      <RoutineSummary plan={routine.plan} />
      <RoutinePlanView plan={routine.plan} warnings={routine.warnings} />
    </div>
  );
}
