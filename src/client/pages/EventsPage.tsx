import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, CalendarDays, Check, Pencil, Plus, Users, X } from 'lucide-react';
import { toast } from 'sonner';
import {
  EVENT_STATUS_LABELS,
  type Event,
  type EventInscription,
  type EventStatus,
} from '../../shared/types';
import { api, getErrorMessage } from '../lib/api';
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
  Modal,
  PageHeader,
  Pagination,
  Textarea,
} from '../components/ui';

type FormState = {
  title: string;
  description: string;
  eventAt: string;
  maxAttendees: string;
};

const EMPTY_FORM: FormState = { title: '', description: '', eventAt: '', maxAttendees: '' };

const STATUS_VARIANT: Record<EventStatus, 'neutral' | 'success' | 'warning' | 'info'> = {
  draft: 'neutral',
  published: 'success',
  closed: 'warning',
  archived: 'info',
};

function toLocalInput(iso: string): string {
  const date = new Date(iso);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function EventsPage() {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [inscriptionsFor, setInscriptionsFor] = useState<Event | null>(null);
  const [offset, setOffset] = useState(0);
  const [limit, setLimit] = useState(10);

  const eventsQuery = useQuery({
    queryKey: ['events', limit, offset],
    queryFn: () =>
      api<{ events: Event[]; total: number; limit: number; offset: number }>(
        `/gym/events?limit=${limit}&offset=${offset}`,
      ),
  });
  const events = eventsQuery.data?.events ?? [];
  const total = eventsQuery.data?.total ?? 0;

  const inscriptionsQuery = useQuery({
    queryKey: ['event-inscriptions', inscriptionsFor?.id],
    queryFn: () =>
      api<{ inscriptions: EventInscription[] }>(
        `/gym/events/${inscriptionsFor!.id}/inscriptions`,
      ),
    enabled: Boolean(inscriptionsFor),
  });

  function invalidate() {
    void queryClient.invalidateQueries({ queryKey: ['events'] });
  }

  const saveMutation = useMutation({
    mutationFn: () => {
      const body = {
        title: form.title,
        description: form.description,
        eventAt: new Date(form.eventAt).toISOString(),
        maxAttendees: form.maxAttendees.trim() ? Number(form.maxAttendees) : null,
      };
      return editingId
        ? api<{ event: Event }>(`/gym/events/${editingId}`, { method: 'PUT', body })
        : api<{ event: Event }>('/gym/events', { method: 'POST', body });
    },
    onSuccess: () => {
      toast.success(editingId ? 'Evento actualizado' : 'Evento creado');
      setForm(EMPTY_FORM);
      setEditingId(null);
      setOffset(0);
      invalidate();
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: number; status: EventStatus }) =>
      api<{ event: Event }>(`/gym/events/${id}/status`, {
        method: 'PATCH',
        body: { status },
      }),
    onSuccess: (_, variables) => {
      toast.success(`Evento ${EVENT_STATUS_LABELS[variables.status].toLowerCase()}`);
      invalidate();
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  function startEdit(event: Event) {
    setEditingId(event.id);
    setForm({
      title: event.title,
      description: event.description,
      eventAt: toLocalInput(event.eventAt),
      maxAttendees: event.maxAttendees ? String(event.maxAttendees) : '',
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function cancelEdit() {
    setEditingId(null);
    setForm(EMPTY_FORM);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Eventos"
        description="Creá eventos, publicalos para que los socios se inscriban y controlá la lista de asistentes."
      />

      <Card>
        <CardHeader>
          <CardTitle>{editingId ? 'Editar evento' : 'Nuevo evento'}</CardTitle>
          <CardDescription>
            La inscripción cierra 1 hora antes del evento y se puede cancelar hasta 2 horas antes.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (!form.eventAt) return;
              saveMutation.mutate();
            }}
          >
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Título" htmlFor="event-title" required>
                <Input
                  id="event-title"
                  value={form.title}
                  minLength={3}
                  maxLength={120}
                  required
                  onChange={(event) => setForm({ ...form, title: event.target.value })}
                />
              </Field>
              <Field label="Fecha y hora" htmlFor="event-date" required>
                <Input
                  id="event-date"
                  type="datetime-local"
                  value={form.eventAt}
                  required
                  onChange={(event) => setForm({ ...form, eventAt: event.target.value })}
                />
              </Field>
            </div>
            <Field label="Descripción" htmlFor="event-description">
              <Textarea
                id="event-description"
                value={form.description}
                maxLength={2000}
                onChange={(event) => setForm({ ...form, description: event.target.value })}
              />
            </Field>
            <Field
              label="Cupo máximo"
              htmlFor="event-capacity"
              hint="Dejalo vacío si no hay límite de inscriptos."
            >
              <Input
                id="event-capacity"
                type="number"
                min={1}
                max={10000}
                value={form.maxAttendees}
                onChange={(event) => setForm({ ...form, maxAttendees: event.target.value })}
              />
            </Field>
            <div className="flex flex-wrap gap-2">
              <Button
                type="submit"
                disabled={saveMutation.isPending || !form.title.trim() || !form.eventAt}
              >
                {editingId ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                {editingId ? 'Guardar cambios' : 'Crear evento'}
              </Button>
              {editingId && (
                <Button variant="outline" onClick={cancelEdit}>
                  <X className="h-4 w-4" /> Cancelar
                </Button>
              )}
            </div>
          </form>
        </CardContent>
      </Card>

      {eventsQuery.isLoading ? (
        <LoadingBlock label="Cargando eventos…" />
      ) : eventsQuery.error ? (
        <Alert variant="danger" title="No pudimos cargar los eventos">
          {getErrorMessage(eventsQuery.error)}
        </Alert>
      ) : events.length === 0 ? (
        <Card>
          <CardContent className="pt-6">
            <EmptyState
              icon={CalendarDays}
              title="Todavía no hay eventos"
              description="Creá el primero con el formulario de arriba. Queda en borrador hasta que lo publiques."
            />
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {events.map((event) => (
            <Card key={event.id}>
              <CardHeader>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <CardTitle>{event.title}</CardTitle>
                    <CardDescription>{formatDateTime(event.eventAt)}</CardDescription>
                  </div>
                  <Badge variant={STATUS_VARIANT[event.status]}>
                    {EVENT_STATUS_LABELS[event.status]}
                  </Badge>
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
                  {event.maxAttendees !== null ? ` de ${event.maxAttendees}` : ' (sin cupo)'}
                </p>
                <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                  {(event.status === 'draft' || event.status === 'published') && (
                    <Button variant="outline" size="sm" onClick={() => startEdit(event)}>
                      <Pencil className="h-4 w-4" /> Editar
                    </Button>
                  )}
                  {event.status === 'draft' && (
                    <Button
                      size="sm"
                      disabled={statusMutation.isPending}
                      onClick={() => statusMutation.mutate({ id: event.id, status: 'published' })}
                    >
                      <Check className="h-4 w-4" /> Publicar
                    </Button>
                  )}
                  {event.status === 'published' && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={statusMutation.isPending}
                      onClick={() => statusMutation.mutate({ id: event.id, status: 'closed' })}
                    >
                      <X className="h-4 w-4" /> Cerrar inscripción
                    </Button>
                  )}
                  <Button variant="outline" size="sm" onClick={() => setInscriptionsFor(event)}>
                    <Users className="h-4 w-4" /> Ver inscriptos
                  </Button>
                  {(event.status === 'draft' ||
                    event.status === 'published' ||
                    event.status === 'closed') && (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={statusMutation.isPending}
                      onClick={() => statusMutation.mutate({ id: event.id, status: 'archived' })}
                    >
                      <Archive className="h-4 w-4" /> Archivar
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
          <Pagination
            total={total}
            limit={limit}
            offset={offset}
            onChange={setOffset}
            onLimitChange={(next) => { setLimit(next); setOffset(0); }}
          />
        </div>
      )}

      <Modal
        open={Boolean(inscriptionsFor)}
        onClose={() => setInscriptionsFor(null)}
        title={`Inscriptos · ${inscriptionsFor?.title ?? ''}`}
        description="Datos cargados al momento de la inscripción."
        size="lg"
      >
        {inscriptionsQuery.isLoading ? (
          <LoadingBlock label="Cargando inscriptos…" />
        ) : inscriptionsQuery.error ? (
          <Alert variant="danger" title="No pudimos cargar los inscriptos">
            {getErrorMessage(inscriptionsQuery.error)}
          </Alert>
        ) : (inscriptionsQuery.data?.inscriptions ?? []).length === 0 ? (
          <EmptyState
            icon={Users}
            title="Todavía no hay inscriptos"
            description="Cuando un socio se inscriba va a aparecer acá."
          />
        ) : (
          <ul className="divide-y divide-slate-100">
            {(inscriptionsQuery.data?.inscriptions ?? []).map((inscription) => (
              <li key={inscription.id} className="space-y-1 py-3 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="min-w-0 truncate font-medium text-slate-800" title={`${inscription.lastName}, ${inscription.firstName}`}>
                    {inscription.lastName}, {inscription.firstName}
                  </p>
                  {inscription.cancelledAt ? (
                    <Badge variant="neutral">Cancelada</Badge>
                  ) : (
                    <Badge variant="success">Inscripto</Badge>
                  )}
                </div>
                <p className="truncate text-sm text-slate-500">
                  {inscription.email} · {inscription.phone}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Modal>
    </div>
  );
}
