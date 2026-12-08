import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { CalendarDays, ChevronRight, CreditCard, Dumbbell } from 'lucide-react';
import type { Member, RoutineListItem } from '../../shared/types';
import { api, getErrorMessage } from '../lib/api';
import { formatDate } from '../lib/utils';
import {
  Alert,
  Badge,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  LoadingBlock,
  PageHeader,
} from '../components/ui';

export function MemberPortalPage() {
  const profileQuery = useQuery({
    queryKey: ['me-profile'],
    queryFn: () => api<{ profile: Member }>('/me/profile'),
  });
  const routinesQuery = useQuery({
    queryKey: ['me-routines'],
    queryFn: () => api<{ routines: RoutineListItem[] }>('/me/routines'),
  });

  if (profileQuery.isLoading || routinesQuery.isLoading) {
    return <LoadingBlock label="Cargando tu portal…" />;
  }

  if (profileQuery.error || !profileQuery.data) {
    return (
      <Alert variant="danger" title="No pudimos cargar tus datos">
        {getErrorMessage(profileQuery.error)}
      </Alert>
    );
  }

  const profile = profileQuery.data.profile;
  const routines = routinesQuery.data?.routines ?? [];
  const membership = profile.currentMembership;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Hola, ${profile.firstName}`}
        description="Acá ves tu plan de entrenamiento semanal y el estado de tu cuota."
      />

      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader className="flex-row items-center gap-2">
            <CreditCard className="h-5 w-5 text-emerald-600" />
            <CardTitle>Tu cuota</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 pt-4">
            {membership ? (
              <>
                <p className="font-semibold text-slate-800">{membership.planName}</p>
                <p className="text-sm text-slate-500">
                  {membership.daysPerWeek} días / semana · vence {formatDate(membership.endsOn)}
                </p>
                <Badge variant={membership.status === 'active' ? 'success' : 'warning'}>
                  {membership.status === 'active' ? 'Activa' : 'Vencida'}
                </Badge>
              </>
            ) : (
              <p className="text-sm text-slate-500">Todavía no tenés una cuota registrada.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center gap-2">
            <CalendarDays className="h-5 w-5 text-emerald-600" />
            <CardTitle>Tu rutina actual</CardTitle>
          </CardHeader>
          <CardContent className="pt-4">
            {routines.length > 0 ? (
              <>
                <p className="font-semibold text-slate-800">{routines[0].goalLabel}</p>
                <p className="text-sm text-slate-500">
                  {routines[0].daysPerWeek} días / semana · versión {routines[0].version}
                </p>
                <Link
                  to={`/portal/rutinas/${routines[0].id}`}
                  className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-emerald-700 hover:text-emerald-800"
                >
                  Ver rutina <ChevronRight className="h-4 w-4" />
                </Link>
                <Link
                  to="/portal/entrenamiento"
                  className="mt-2 flex items-center gap-1 text-sm font-semibold text-emerald-700 hover:text-emerald-800"
                >
                  Registrar entrenamiento <ChevronRight className="h-4 w-4" />
                </Link>
              </>
            ) : (
              <p className="text-sm text-slate-500">
                El gimnasio todavía no generó tu rutina.
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardContent className="flex flex-col gap-2 pt-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <CalendarDays className="h-5 w-5 text-emerald-600" />
            <div>
              <p className="font-semibold text-slate-800">Eventos del gimnasio</p>
              <p className="text-sm text-slate-500">Inscribite a las próximas actividades.</p>
            </div>
          </div>
          <Link
            to="/portal/eventos"
            className="inline-flex items-center gap-1 text-sm font-semibold text-emerald-700 hover:text-emerald-800"
          >
            Ver eventos <ChevronRight className="h-4 w-4" />
          </Link>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex-row items-center gap-2">
          <Dumbbell className="h-5 w-5 text-emerald-600" />
          <CardTitle>Historial de rutinas</CardTitle>
        </CardHeader>
        <CardContent className="pt-4">
          {routines.length === 0 ? (
            <EmptyState
              icon={Dumbbell}
              title="Sin rutinas por ahora"
              description="Cuando el gimnasio te asigne una rutina, va a aparecer acá."
            />
          ) : (
            <ul className="divide-y divide-slate-100">
              {routines.map((routine) => (
                <li key={routine.id}>
                  <Link
                    to={`/portal/rutinas/${routine.id}`}
                    className="flex items-center justify-between gap-3 py-3 transition hover:text-emerald-700"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-slate-800">
                        Versión {routine.version} · {routine.goalLabel}
                      </p>
                      <p className="text-xs text-slate-500">
                        {routine.daysPerWeek} días / semana · {formatDate(routine.createdAt)}
                      </p>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
