import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { CalendarDays, ChevronRight, Copy, CreditCard, Dumbbell, Landmark } from 'lucide-react';
import type { Member, PaymentInfo, RoutineListItem } from '../../shared/types';
import { api, getErrorMessage } from '../lib/api';
import { useOfflineMode } from '../lib/use-offline';
import { toast } from 'sonner';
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
  const offline = useOfflineMode();
  const profileQuery = useQuery({
    queryKey: ['me-profile'],
    queryFn: () => api<{ profile: Member }>('/me/profile'),
  });
  const routinesQuery = useQuery({
    queryKey: ['me-routines'],
    queryFn: () => api<{ routines: RoutineListItem[] }>('/me/routines'),
  });
  const paymentInfoQuery = useQuery({
    queryKey: ['me-payment-info'],
    queryFn: () => api<PaymentInfo>('/me/payment-info'),
  });

  if (!profileQuery.data && (profileQuery.isLoading || routinesQuery.isLoading)) {
    return <LoadingBlock label="Cargando tu portal…" />;
  }

  if (!profileQuery.data) {
    return (
      <Alert variant="danger" title="No pudimos cargar tus datos">
        {offline
          ? 'Sin conexión y no hay datos guardados en este dispositivo.'
          : getErrorMessage(profileQuery.error)}
      </Alert>
    );
  }

  const profile = profileQuery.data.profile;
  const routines = routinesQuery.data?.routines ?? [];
  const membership = profile.currentMembership;
  const paymentInfo = paymentInfoQuery.data;
  const hasPaymentInfo = Boolean(paymentInfo && (paymentInfo.alias || paymentInfo.cbu || paymentInfo.holder || paymentInfo.notes));

  async function copy(value: string, label: string) {
    try { await navigator.clipboard.writeText(value); toast.success(`${label} copiado`); } catch { toast.error('No pudimos copiar'); }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Hola, ${profile.firstName}`}
        description="Acá ves tu plan de entrenamiento semanal y el estado de tu cuota."
      />

      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader className="flex-row items-center gap-2">
            <CreditCard className="h-5 w-5 gym-accent-text" />
            <CardTitle>Tu cuota</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 pt-4">
            {membership ? (
              <>
                <p className="font-semibold text-slate-800">{membership.planName}</p>
                <p className="text-sm text-slate-500">
                  {membership.daysPerWeek === 1
                    ? `Pase por día · vence ${formatDate(membership.endsOn)}`
                    : `${membership.daysPerWeek} días / semana · vence ${formatDate(membership.endsOn)}`}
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
            <Landmark className="h-5 w-5 gym-accent-text" />
            <CardTitle>Cómo pagar tu cuota</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 pt-4 text-sm">
            {hasPaymentInfo && paymentInfo ? (
              <>
                <p className="text-xs text-slate-500">Transferí a estos datos y avisá al gimnasio con el comprobante.</p>
                {paymentInfo.alias && <div className="flex items-center justify-between gap-2"><span className="text-slate-500">Alias</span><span className="flex items-center gap-2 font-medium text-slate-800">{paymentInfo.alias}<button type="button" onClick={() => void copy(paymentInfo.alias, 'Alias')} aria-label="Copiar alias"><Copy className="h-4 w-4 text-slate-400" /></button></span></div>}
                {paymentInfo.cbu && <div className="flex items-center justify-between gap-2"><span className="text-slate-500">CBU/CVU</span><span className="flex items-center gap-2 break-all font-medium text-slate-800">{paymentInfo.cbu}<button type="button" onClick={() => void copy(paymentInfo.cbu, 'CBU/CVU')} aria-label="Copiar CBU"><Copy className="h-4 w-4 text-slate-400" /></button></span></div>}
                {paymentInfo.holder && <div><span className="text-slate-500">Titular</span><p className="font-medium text-slate-800">{paymentInfo.holder}</p></div>}
                {paymentInfo.notes && <p className="rounded-lg bg-slate-50 p-2 text-xs text-slate-600">{paymentInfo.notes}</p>}
              </>
            ) : offline ? (
              <p className="text-slate-500">No hay datos de pago guardados en este dispositivo.</p>
            ) : (
              <p className="text-slate-500">El gimnasio todavía no cargó datos para transferir. Preguntale en el mostrador.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center gap-2">
            <CalendarDays className="h-5 w-5 gym-accent-text" />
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
                  className="mt-3 inline-flex items-center gap-1 text-sm font-semibold gym-accent-text hover:opacity-80"
                >
                  Ver rutina <ChevronRight className="h-4 w-4" />
                </Link>
                <Link
                  to="/portal/entrenamiento"
                  className="mt-2 flex items-center gap-1 text-sm font-semibold gym-accent-text hover:opacity-80"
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
            <CalendarDays className="h-5 w-5 gym-accent-text" />
            <div>
              <p className="font-semibold text-slate-800">Eventos del gimnasio</p>
              <p className="text-sm text-slate-500">Inscribite a las próximas actividades.</p>
            </div>
          </div>
          <Link
            to="/portal/eventos"
            className="inline-flex items-center gap-1 text-sm font-semibold gym-accent-text hover:opacity-80"
          >
            Ver eventos <ChevronRight className="h-4 w-4" />
          </Link>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex-row items-center gap-2">
          <Dumbbell className="h-5 w-5 gym-accent-text" />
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
                    className="flex items-center justify-between gap-3 py-3 transition hover:gym-accent-text"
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
