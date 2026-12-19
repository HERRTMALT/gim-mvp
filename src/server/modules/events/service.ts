import type { EventInput, EventStatusInput, InscriptionInput } from '../../../shared/schemas';
import {
  EVENT_STATUS_LABELS,
  type AuthUser,
  type Event,
  type EventInscription,
  type EventStatus,
} from '../../../shared/types';
import { ConflictError, NotFoundError, ValidationError } from '../../shared/errors';
import { sendInscriptionConfirmationEmail } from '../../infra/email';
import { env } from '../../config/env';
import { recordAudit } from '../audit/repository';
import { getGymNameById } from '../gym/repository';
import {
  cancelInscription,
  createEvent,
  createInscription,
  getEvent,
  getEventForMember,
  listEvents,
  listInscriptions,
  listPublishedEvents,
  setEventStatus,
  updateEvent,
} from './repository';

// Máquina de estados: único lugar donde se validan las transiciones.
const TRANSITIONS: Record<EventStatus, EventStatus[]> = {
  draft: ['published', 'archived'],
  published: ['closed', 'archived'],
  closed: ['archived'],
  archived: [],
};

function requireMemberId(actor: AuthUser): number {
  if (!actor.memberId) throw new NotFoundError('Socio no encontrado');
  return actor.memberId;
}

function assertTransition(from: EventStatus, to: EventStatus): void {
  if (!TRANSITIONS[from].includes(to)) {
    throw new ConflictError(
      `No se puede pasar un evento de ${EVENT_STATUS_LABELS[from]} a ${EVENT_STATUS_LABELS[to]}`,
    );
  }
}

function assertInscriptionOpen(event: Event): void {
  if (event.status !== 'published') {
    throw new ConflictError('El evento no acepta inscripciones');
  }
  if (Date.now() >= Date.parse(event.registrationClosesAt)) {
    throw new ConflictError('La inscripción ya cerró');
  }
  if (event.maxAttendees !== null && event.inscriptionCount >= event.maxAttendees) {
    throw new ConflictError('El evento no tiene cupo disponible');
  }
}

export function listAdminEvents(input: { limit: number; offset: number }): Promise<{
  items: Event[];
  total: number;
}> {
  return listEvents(input.limit, input.offset);
}

export function createAdminEvent(actor: AuthUser, input: EventInput): Promise<Event> {
  return createEvent({
    title: input.title,
    description: input.description,
    eventAt: input.eventAt,
    maxAttendees: input.maxAttendees,
    createdBy: actor.id,
  });
}

export async function editAdminEvent(id: number, input: EventInput): Promise<Event> {
  const event = await getEvent(id);
  if (!event) throw new NotFoundError('Evento no encontrado');
  if (event.status === 'closed' || event.status === 'archived') {
    throw new ConflictError('No se puede editar un evento cerrado o archivado');
  }
  const updated = await updateEvent(id, input);
  if (!updated) throw new NotFoundError('Evento no encontrado');
  return updated;
}

export async function changeEventStatus(id: number, input: EventStatusInput): Promise<Event> {
  const event = await getEvent(id);
  if (!event) throw new NotFoundError('Evento no encontrado');
  assertTransition(event.status, input.status);

  if (input.status === 'published' && Date.parse(event.eventAt) <= Date.now()) {
    throw new ValidationError('No se puede publicar un evento cuya fecha ya pasó');
  }

  const updated = await setEventStatus(id, input.status);
  if (!updated) throw new NotFoundError('Evento no encontrado');
  return updated;
}

export async function getAdminEvent(id: number): Promise<Event> {
  const event = await getEvent(id);
  if (!event) throw new NotFoundError('Evento no encontrado');
  return event;
}

export async function getEventInscriptions(eventId: number): Promise<EventInscription[]> {
  const event = await getEvent(eventId);
  if (!event) throw new NotFoundError('Evento no encontrado');
  return listInscriptions(eventId);
}

export function listMyEvents(actor: AuthUser) {
  return listPublishedEvents(requireMemberId(actor));
}

export async function getMyEvent(actor: AuthUser, id: number) {
  const event = await getEventForMember(id, requireMemberId(actor));
  if (!event) throw new NotFoundError('Evento no encontrado');
  // Un socio solo ve eventos publicados; el resto existe solo para el admin.
  if (event.status !== 'published' && !event.myInscription) {
    throw new NotFoundError('Evento no encontrado');
  }
  return event;
}

export async function inscribe(actor: AuthUser, eventId: number, input: InscriptionInput) {
  const memberId = requireMemberId(actor);
  const event = await getEventForMember(eventId, memberId);
  if (!event) throw new NotFoundError('Evento no encontrado');

  assertInscriptionOpen(event);
  if (event.myInscription && !event.myInscription.cancelledAt) {
    throw new ConflictError('Ya estás inscripto a este evento');
  }

  const inscription = await createInscription({
    eventId,
    memberId,
    firstName: input.firstName,
    lastName: input.lastName,
    email: input.email,
    phone: input.phone,
  });

  await recordAudit({
    actorId: actor.id,
    gymId: actor.gymId,
    action: 'event.inscription_created',
    entityType: 'event_inscription',
    entityId: inscription.id,
    metadata: { eventId },
  });

  // La confirmación es best-effort: si falla el email, la inscripción ya quedó.
  const gymName = (actor.gymId ? await getGymNameById(actor.gymId) : undefined) ?? env.GYM_NAME;
  await sendInscriptionConfirmationEmail(
    input.email,
    gymName,
    `${input.firstName} ${input.lastName}`.trim(),
    event.title,
    new Date(event.eventAt).toLocaleString('es-AR', {
      dateStyle: 'short',
      timeStyle: 'short',
      timeZone: env.APP_TZ ?? env.TZ,
    }),
  );

  return inscription;
}

export async function cancelMyInscription(actor: AuthUser, eventId: number): Promise<void> {
  const memberId = requireMemberId(actor);
  const event = await getEventForMember(eventId, memberId);
  if (!event) throw new NotFoundError('Evento no encontrado');

  const inscription = event.myInscription;
  if (!inscription || inscription.cancelledAt) {
    throw new NotFoundError('No estás inscripto a este evento');
  }
  if (Date.now() > Date.parse(event.cancellationDeadline)) {
    throw new ConflictError('La cancelación ya cerró');
  }

  const cancelled = await cancelInscription(eventId, memberId);
  if (!cancelled) throw new NotFoundError('No estás inscripto a este evento');

  await recordAudit({
    actorId: actor.id,
    gymId: actor.gymId,
    action: 'event.inscription_cancelled',
    entityType: 'event_inscription',
    entityId: inscription.id,
    metadata: { eventId },
  });
}
