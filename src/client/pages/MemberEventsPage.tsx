import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, Check, ChevronLeft, Users, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import type { Member, MemberEvent } from '../../shared/types';
import { api, getErrorMessage } from '../lib/api';
import { useOfflineMode } from '../lib/use-offline';
import { formatDateTime } from '../lib/utils';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  Field,
  Input,
  LoadingBlock,
  PageHeader,
} from '../components/ui';

type InscriptionForm = {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
};

const EMPTY_FORM: InscriptionForm = { firstName: '', lastName: '', email: '', phone: '' };

export function MemberEventsPage() {
  const offline = useOfflineMode();
  const queryClient = useQueryClient();
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [form, setForm] = useState<InscriptionForm>(EMPTY_FORM);

  const eventsQuery = useQuery({
    queryKey: ['me-events'],
    queryFn: () => api<{ events: MemberEvent[] }>('/me/events'),
  });
  const profileQuery = useQuery({
    queryKey: ['me-profile'],
    queryFn: () => api<{ profile: Member }>('/me/profile'),
  });

  function invalidate() {
    void queryClient.invalidateQueries({ queryKey: ['me-events'] });
  }

  const createMutation = useMutation({
    mutationFn: (eventId: number) =>
      api(`/me/events/${eventId}/inscriptions`, { method: 'POST', body: form }),
    onSuccess: () => {
      toast.success('Inscripción confirmada');
      setSelectedId(null);
      setForm(EMPTY_FORM);
      invalidate();
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const cancelMutation = useMutation({
    mutationFn: (eventId: number) =>
      api(`/me/events/${eventId}/inscriptions`, { method: 'DELETE' }),
    onSuccess: () => {
      toast.success('Inscripción cancelada');
      invalidate();
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  function openForm(event: MemberEvent) {
    const profile = profileQuery.data?.profile;
    setSelectedId(event.id);
    setForm({
      firstName: profile?.firstName ?? '',
      lastName: profile?.lastName ?? '',
      email: profile?.email ?? '',
      phone: profile?.phone ?? '',
    });
  }

  const events = eventsQuery.data?.events ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Eventos"
        description="Inscribite a las actividades del gimnasio y cancelá tu lugar si no podés asistir."
      />

      {offline && (
        <Alert variant="warning" title="Sin conexión">
          Podés ver los eventos guardados, pero no inscribirte ni cancelar hasta recuperar internet.
        </Alert>
      )}

      {!eventsQuery.data && eventsQuery.isLoading ? (
        <LoadingBlock label="Cargando eventos…" />
      ) : eventsQuery.error && !eventsQuery.data ? (
        <Alert variant="danger" title="No pudimos cargar los eventos">
          {offline
            ? 'Sin conexión y no hay eventos guardados en este dispositivo.'
            : getErrorMessage(eventsQuery.error)}
        </Alert>
      ) : offline && !eventsQuery.data ? (
        <Alert variant="warning" title="Sin conexión">
          No hay eventos guardados en este dispositivo.
        </Alert>
      ) : events.length === 0 ? (
        <Card>
          <CardContent className="pt-6">
            <EmptyState
              icon={CalendarDays}
              title="No hay eventos publicados"
              description="Cuando el gimnasio publique una actividad, la vas a ver acá."
            />
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {events.map((event) => {
            const inscription = event.myInscription;
            const active = Boolean(inscription && !inscription.cancelledAt);
            const full =
              event.maxAttendees !== null && event.inscriptionCount >= event.maxAttendees;
            const cancellationClosed = Date.now() > Date.parse(event.cancellationDeadline);
            const editing = selectedId === event.id;

            return (
              <Card key={event.id}>
                <CardHeader>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <CardTitle>{event.title}</CardTitle>
                      <CardDescription>{formatDateTime(event.eventAt)}</CardDescription>
                    </div>
                    {active ? (
                      <Badge variant="success">
                        <Check className="h-3 w-3" /> Inscripto
                      </Badge>
                    ) : full ? (
                      <Badge variant="warning">Cupo completo</Badge>
                    ) : null}
                  </div>
                </CardHeader>
                <CardContent className="space-y-4 pt-4">
                  {event.description && (
                    <p className="whitespace-pre-line break-words text-sm text-slate-600">
                      {event.description}
                    </p>
                  )}
                  <p className="flex items-center gap-1.5 text-sm text-slate-500">
                    <Users className="h-4 w-4" />
                    {event.inscriptionCount} inscripto{event.inscriptionCount === 1 ? '' : 's'}
                    {event.maxAttendees !== null ? ` de ${event.maxAttendees}` : ''}
                  </p>

                  {active ? (
                    <div className="flex flex-col gap-2 border-t border-slate-100 pt-3 sm:flex-row sm:items-center sm:justify-between">
                      <p className="text-xs text-slate-500">
                        Podés cancelar hasta {formatDateTime(event.cancellationDeadline)}.
                      </p>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={offline || cancellationClosed || cancelMutation.isPending}
                        onClick={() => cancelMutation.mutate(event.id)}
                      >
                        <X className="h-4 w-4" /> Cancelar inscripción
                      </Button>
                    </div>
                  ) : editing ? (
                    <form
                      className="space-y-4 border-t border-slate-100 pt-3"
                      onSubmit={(submitEvent) => {
                        submitEvent.preventDefault();
                        createMutation.mutate(event.id);
                      }}
                    >
                      <div className="grid gap-3 sm:grid-cols-2">
                        <Field label="Nombre" htmlFor={`event-first-${event.id}`} required>
                          <Input
                            id={`event-first-${event.id}`}
                            value={form.firstName}
                            minLength={3}
                            maxLength={80}
                            required
                            onChange={(input) =>
                              setForm({ ...form, firstName: input.target.value })
                            }
                          />
                        </Field>
                        <Field label="Apellido" htmlFor={`event-last-${event.id}`} required>
                          <Input
                            id={`event-last-${event.id}`}
                            value={form.lastName}
                            minLength={3}
                            maxLength={80}
                            required
                            onChange={(input) =>
                              setForm({ ...form, lastName: input.target.value })
                            }
                          />
                        </Field>
                        <Field label="Email" htmlFor={`event-email-${event.id}`} required>
                          <Input
                            id={`event-email-${event.id}`}
                            type="email"
                            value={form.email}
                            required
                            onChange={(input) => setForm({ ...form, email: input.target.value })}
                          />
                        </Field>
                        <Field
                          label="Teléfono"
                          htmlFor={`event-phone-${event.id}`}
                          hint="Entre 8 y 20 dígitos. Podés usar espacios, + o -."
                          required
                        >
                          <Input
                            id={`event-phone-${event.id}`}
                            value={form.phone}
                            pattern="[\d\s+-]{8,20}"
                            required
                            onChange={(input) => setForm({ ...form, phone: input.target.value })}
                          />
                        </Field>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button type="submit" disabled={offline || createMutation.isPending}>
                          <Check className="h-4 w-4" /> Confirmar inscripción
                        </Button>
                        <Button variant="outline" onClick={() => setSelectedId(null)}>
                          Cancelar
                        </Button>
                      </div>
                    </form>
                  ) : (
                    <div className="flex flex-col gap-2 border-t border-slate-100 pt-3 sm:flex-row sm:items-center sm:justify-between">
                      <p className="text-xs text-slate-500">
                        La inscripción cierra el {formatDateTime(event.registrationClosesAt)}.
                      </p>
                      <Button
                        size="sm"
                        disabled={offline || full}
                        onClick={() => openForm(event)}
                      >
                        <Check className="h-4 w-4" />
                        {offline ? 'Requiere conexión' : full ? 'Sin cupo' : 'Inscribirme'}
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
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
