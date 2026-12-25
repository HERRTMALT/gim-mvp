import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { CalendarCheck, Check, ChevronLeft, ChevronRight, Dumbbell, Undo2 } from 'lucide-react';
import { toast } from 'sonner';
import type { Routine, RoutineListItem, WorkoutLog } from '../../shared/types';
import { api, getErrorMessage } from '../lib/api';
import { useOfflineMode } from '../lib/use-offline';
import { todayISO } from '../lib/utils';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  Input,
  LoadingBlock,
  PageHeader,
} from '../components/ui';

const WEEKDAYS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

function isoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function addDays(date: Date, days: number): Date {
  const copy = new Date(date);
  copy.setDate(copy.getDate() + days);
  return copy;
}

function weekStartOf(value: string): Date {
  const date = new Date(`${value}T12:00:00`);
  const offset = (date.getDay() + 6) % 7;
  return addDays(date, -offset);
}

function monthBounds(value: string): { first: string; last: string } {
  const [year, month] = value.split('-').map(Number);
  const first = new Date(year, month - 1, 1, 12);
  const last = new Date(year, month, 0, 12);
  return { first: isoDate(first), last: isoDate(last) };
}

export function MemberTrainingPage() {
  const [selectedDate, setSelectedDate] = useState(todayISO);
  const offline = useOfflineMode();
  const queryClient = useQueryClient();

  const routinesQuery = useQuery({
    queryKey: ['me-routines'],
    queryFn: () => api<{ routines: RoutineListItem[] }>('/me/routines'),
  });
  const currentRoutine = routinesQuery.data?.routines?.[0];

  const routineQuery = useQuery({
    queryKey: ['me-routine', currentRoutine ? String(currentRoutine.id) : ''],
    queryFn: () => api<{ routine: Routine }>(`/me/routines/${currentRoutine!.id}`),
    enabled: Boolean(currentRoutine?.id),
  });
  const routine = routineQuery.data?.routine;

  const weekStart = weekStartOf(selectedDate);
  const weekDays = Array.from({ length: 7 }, (_, index) => isoDate(addDays(weekStart, index)));
  const { first: monthFirst, last: monthLast } = monthBounds(selectedDate);
  const rangeFrom = weekDays[0] < monthFirst ? weekDays[0] : monthFirst;
  const rangeTo = weekDays[6] > monthLast ? weekDays[6] : monthLast;

  const logsQuery = useQuery({
    queryKey: ['me-training', rangeFrom, rangeTo],
    queryFn: () => api<{ logs: WorkoutLog[] }>(`/me/training?from=${rangeFrom}&to=${rangeTo}`),
  });
  const logs = logsQuery.data?.logs ?? [];

  function invalidate() {
    void queryClient.invalidateQueries({ queryKey: ['me-training'] });
  }

  const createMutation = useMutation({
    mutationFn: (dayIndex: number) =>
      api('/me/training', {
        method: 'POST',
        body: { routineId: routine!.id, dayIndex, performedOn: selectedDate },
      }),
    onSuccess: () => {
      toast.success('Sesión registrada');
      invalidate();
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => api(`/me/training/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast.success('Registro eliminado');
      invalidate();
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  if (
    (!routinesQuery.data && routinesQuery.isLoading) ||
    (currentRoutine?.id && !routineQuery.data && routineQuery.isLoading)
  ) {
    return <LoadingBlock label="Cargando tu entrenamiento…" />;
  }

  const weekLogs = logs.filter((log) => weekDays.includes(log.performedOn));
  const monthLogs = logs.filter(
    (log) => log.performedOn >= monthFirst && log.performedOn <= monthLast,
  );
  const plannedWeek = routine?.plan.summary.daysPerWeek ?? 0;
  const daysInMonth = Number(monthLast.slice(8, 10));
  const plannedMonth = plannedWeek * Math.ceil(daysInMonth / 7);

  function logForDay(dayIndex: number) {
    return logs.find(
      (log) =>
        log.routineId === routine?.id &&
        log.performedOn === selectedDate &&
        log.dayIndex === dayIndex,
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Mi entrenamiento"
        description="Marcá las sesiones que hiciste y mirá tu adherencia semanal y mensual."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="icon"
              aria-label="Semana anterior"
              onClick={() => setSelectedDate(isoDate(addDays(new Date(`${selectedDate}T12:00:00`), -7)))}
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Input
              type="date"
              value={selectedDate}
              onChange={(event) => setSelectedDate(event.target.value || todayISO())}
              className="w-44"
            />
            <Button
              variant="outline"
              size="icon"
              aria-label="Semana siguiente"
              onClick={() => setSelectedDate(isoDate(addDays(new Date(`${selectedDate}T12:00:00`), 7)))}
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setSelectedDate(todayISO())}>
              Hoy
            </Button>
          </div>
        }
      />

      {routinesQuery.error && !routinesQuery.data && (
        <Alert variant="danger" title="No pudimos cargar tus rutinas">
          {offline
            ? 'Sin conexión y no hay rutinas guardadas en este dispositivo.'
            : getErrorMessage(routinesQuery.error)}
        </Alert>
      )}
      {logsQuery.error && !logsQuery.data && (
        <Alert variant="danger" title="No pudimos cargar tus registros">
          {offline
            ? 'Sin conexión y no hay registros guardados para este período.'
            : getErrorMessage(logsQuery.error)}
        </Alert>
      )}
      {offline && (
        <Alert variant="warning" title="Sin conexión">
          Podés consultar tu rutina y los registros guardados, pero no registrar ni quitar sesiones
          hasta recuperar internet.
        </Alert>
      )}

      {!routine ? (
        offline && !routinesQuery.data ? (
          <Alert variant="warning" title="Sin conexión">
            No hay rutinas guardadas en este dispositivo.
          </Alert>
        ) : (
          <Card>
            <CardContent className="pt-6">
              <EmptyState
                icon={Dumbbell}
                title="Todavía no tenés una rutina"
                description="Cuando el gimnasio te asigne una rutina, vas a poder registrar tus sesiones acá."
              />
            </CardContent>
          </Card>
        )
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <Card>
              <CardHeader className="flex-row items-center gap-2">
                <CalendarCheck className="h-5 w-5 gym-accent-text" />
                <CardTitle>Esta semana</CardTitle>
              </CardHeader>
              <CardContent className="pt-4">
                <p className="text-2xl font-bold text-slate-900">
                  {weekLogs.length} / {plannedWeek}
                </p>
                <p className="text-sm text-slate-500">sesiones registradas</p>
                <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-emerald-500"
                    style={{
                      width: `${plannedWeek ? Math.min(100, (weekLogs.length / plannedWeek) * 100) : 0}%`,
                    }}
                  />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex-row items-center gap-2">
                <Dumbbell className="h-5 w-5 gym-accent-text" />
                <CardTitle>Este mes</CardTitle>
              </CardHeader>
              <CardContent className="pt-4">
                <p className="text-2xl font-bold text-slate-900">
                  {monthLogs.length} / {plannedMonth}
                </p>
                <p className="text-sm text-slate-500">sesiones registradas</p>
                <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-emerald-500"
                    style={{
                      width: `${plannedMonth ? Math.min(100, (monthLogs.length / plannedMonth) * 100) : 0}%`,
                    }}
                  />
                </div>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader className="flex-row items-center gap-2">
              <CalendarCheck className="h-5 w-5 gym-accent-text" />
              <CardTitle>Semana del {selectedDate}</CardTitle>
            </CardHeader>
            <CardContent className="pt-4">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
                {weekDays.map((day, index) => {
                  const dayLogs = logs.filter(
                    (log) => log.performedOn === day && log.routineId === routine.id,
                  );
                  const isSelected = day === selectedDate;
                  return (
                    <div
                      key={day}
                      className={
                        isSelected
                          ? 'rounded-xl border border-emerald-300 bg-emerald-50 p-2'
                          : 'rounded-xl border border-slate-200 p-2'
                      }
                    >
                      <p className="text-xs font-semibold uppercase text-slate-500">
                        {WEEKDAYS[index]}
                      </p>
                      <p className="text-sm font-medium text-slate-800">{day.slice(8, 10)}</p>
                      <div className="mt-2 space-y-1">
                        {dayLogs.length === 0 ? (
                          <p className="text-xs text-slate-400">—</p>
                        ) : (
                          dayLogs.map((log) => (
                            <p key={log.id} className="truncate text-xs gym-accent-text">
                              {routine.plan.days[log.dayIndex]?.name ?? `Día ${log.dayIndex + 1}`}
                            </p>
                          ))
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex-row items-center gap-2">
              <Dumbbell className="h-5 w-5 gym-accent-text" />
              <CardTitle>Días de tu rutina</CardTitle>
            </CardHeader>
            <CardContent className="pt-4">
              <p className="mb-3 text-sm text-slate-500">
                Registrás la sesión en la fecha seleccionada: {selectedDate}.
              </p>
              <ul className="divide-y divide-slate-100">
                {routine.plan.days.map((day, index) => {
                  const log = logForDay(index);
                  const busy =
                    (createMutation.isPending && createMutation.variables === index) ||
                    (deleteMutation.isPending && deleteMutation.variables === log?.id);
                  return (
                    <li
                      key={`${day.name}-${index}`}
                      className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-slate-800">
                          Día {index + 1} · {day.name}
                        </p>
                        {day.focus.length > 0 && (
                          <p className="truncate text-xs text-slate-500">{day.focus.join(' · ')}</p>
                        )}
                      </div>
                      {log ? (
                        <div className="flex items-center gap-2">
                          <Badge variant="success">
                            <Check className="mr-1 h-3 w-3" /> Hecho
                          </Badge>
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={offline || busy}
                            onClick={() => deleteMutation.mutate(log.id)}
                          >
                            <Undo2 className="h-4 w-4" /> Quitar
                          </Button>
                        </div>
                      ) : (
                        <Button
                          size="sm"
                          disabled={offline || busy}
                          onClick={() => createMutation.mutate(index)}
                        >
                          <Check className="h-4 w-4" /> Registrar
                        </Button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </CardContent>
          </Card>
        </>
      )}

      <Link
        to="/portal"
        className="inline-flex items-center gap-1 text-sm font-medium text-slate-500 hover:text-slate-800"
      >
        <ChevronLeft className="h-4 w-4" /> Volver al portal
      </Link>
    </div>
  );
}
