import type { Event, EventInscription, MemberEvent } from '../../../shared/types';
import { queryAll, queryOne, transaction } from '../../infra/db';
import { getDefaultGymId } from '../../infra/db/tenant';
import { ConflictError, NotFoundError } from '../../shared/errors';
import {
  mapEvent,
  mapEventInscription,
  type EventInscriptionRow,
  type EventRow,
} from '../../shared/mappers';

type MemberEventRow = EventRow & {
  my_inscription_id: number | null;
  my_member_id: number | null;
  my_first_name: string | null;
  my_last_name: string | null;
  my_email: string | null;
  my_phone: string | null;
  my_cancelled_at: string | Date | null;
  my_created_at: string | Date | null;
};

const EVENT_COLUMNS = `e.*,
  (select count(*)::int from event_inscriptions i
    where i.event_id = e.id and i.cancelled_at is null) as inscription_count`;

function mapMemberEvent(row: MemberEventRow): MemberEvent {
  const event = mapEvent(row);
  if (row.my_inscription_id === null) return { ...event, myInscription: null };
  return {
    ...event,
    myInscription: mapEventInscription({
      id: row.my_inscription_id,
      event_id: row.id,
      member_id: row.my_member_id ?? 0,
      first_name: row.my_first_name ?? '',
      last_name: row.my_last_name ?? '',
      email: row.my_email ?? '',
      phone: row.my_phone ?? '',
      cancelled_at: row.my_cancelled_at,
      created_at: row.my_created_at ?? row.created_at,
    }),
  };
}

export async function listEvents(
  limit: number,
  offset: number,
): Promise<{ items: Event[]; total: number }> {
  const gymId = await getDefaultGymId();
  const totalRow = await queryOne<{ total: number }>(
    'select count(*)::int as total from events e where e.gym_id = $1',
    [gymId],
  );
  const rows = await queryAll<EventRow>(
    `select ${EVENT_COLUMNS} from events e
     where e.gym_id = $1
     order by e.event_at desc
     limit $2 offset $3`,
    [gymId, limit, offset],
  );
  return { items: rows.map(mapEvent), total: totalRow?.total ?? 0 };
}

export async function getEvent(id: number): Promise<Event | undefined> {
  const gymId = await getDefaultGymId();
  const row = await queryOne<EventRow>(
    `select ${EVENT_COLUMNS} from events e where e.id = $1 and e.gym_id = $2`,
    [id, gymId],
  );
  return row ? mapEvent(row) : undefined;
}

export async function createEvent(params: {
  title: string;
  description: string;
  eventAt: string;
  maxAttendees: number | null;
  createdBy: number | null;
}): Promise<Event> {
  const gymId = await getDefaultGymId();
  const row = await queryOne<EventRow>(
    `insert into events (
       gym_id, title, description, event_at,
       registration_closes_at, cancellation_deadline, status, max_attendees, created_by
     ) values (
       $1, $2, $3, $4,
       $4::timestamptz - interval '1 hour', $4::timestamptz - interval '2 hours',
       'draft', $5, $6
     )
     returning *, 0 as inscription_count`,
    [gymId, params.title, params.description, params.eventAt, params.maxAttendees, params.createdBy],
  );
  return mapEvent(row!);
}

export async function updateEvent(
  id: number,
  params: {
    title: string;
    description: string;
    eventAt: string;
    maxAttendees: number | null;
  },
): Promise<Event | undefined> {
  const gymId = await getDefaultGymId();
  const row = await queryOne<EventRow>(
    `update events e set
       title = $3,
       description = $4,
       event_at = $5,
       registration_closes_at = $5::timestamptz - interval '1 hour',
       cancellation_deadline = $5::timestamptz - interval '2 hours',
       max_attendees = $6,
       updated_at = now()
     where e.id = $1 and e.gym_id = $2
     returning ${EVENT_COLUMNS}`,
    [id, gymId, params.title, params.description, params.eventAt, params.maxAttendees],
  );
  return row ? mapEvent(row) : undefined;
}

export async function setEventStatus(
  id: number,
  status: Event['status'],
): Promise<Event | undefined> {
  const gymId = await getDefaultGymId();
  const row = await queryOne<EventRow>(
    `update events e set status = $3, updated_at = now()
     where e.id = $1 and e.gym_id = $2
     returning ${EVENT_COLUMNS}`,
    [id, gymId, status],
  );
  return row ? mapEvent(row) : undefined;
}

export async function listPublishedEvents(memberId: number): Promise<MemberEvent[]> {
  const gymId = await getDefaultGymId();
  const rows = await queryAll<MemberEventRow>(
    `select ${EVENT_COLUMNS},
       i.id as my_inscription_id,
       i.member_id as my_member_id,
       i.first_name as my_first_name,
       i.last_name as my_last_name,
       i.email as my_email,
       i.phone as my_phone,
       i.cancelled_at as my_cancelled_at,
       i.created_at as my_created_at
     from events e
     left join event_inscriptions i on i.event_id = e.id and i.member_id = $2
     where e.gym_id = $1 and e.status = 'published' and e.event_at >= now()
     order by e.event_at`,
    [gymId, memberId],
  );
  return rows.map(mapMemberEvent);
}

export async function getEventForMember(
  id: number,
  memberId: number,
): Promise<MemberEvent | undefined> {
  const gymId = await getDefaultGymId();
  const row = await queryOne<MemberEventRow>(
    `select ${EVENT_COLUMNS},
       i.id as my_inscription_id,
       i.member_id as my_member_id,
       i.first_name as my_first_name,
       i.last_name as my_last_name,
       i.email as my_email,
       i.phone as my_phone,
       i.cancelled_at as my_cancelled_at,
       i.created_at as my_created_at
     from events e
     left join event_inscriptions i on i.event_id = e.id and i.member_id = $3
     where e.id = $1 and e.gym_id = $2`,
    [id, gymId, memberId],
  );
  return row ? mapMemberEvent(row) : undefined;
}

export async function listInscriptions(eventId: number): Promise<EventInscription[]> {
  const gymId = await getDefaultGymId();
  const rows = await queryAll<EventInscriptionRow>(
    `select * from event_inscriptions
     where event_id = $1 and gym_id = $2
     order by created_at`,
    [eventId, gymId],
  );
  return rows.map(mapEventInscription);
}

export function createInscription(params: {
  eventId: number;
  memberId: number;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
}): Promise<EventInscription> {
  return transaction(async () => {
    const gymId = await getDefaultGymId();
    const event = await queryOne<{ id: number; max_attendees: number | null }>(
      `select id, max_attendees from events
       where id = $1 and gym_id = $2
       for update`,
      [params.eventId, gymId],
    );
    if (!event) throw new NotFoundError('Evento no encontrado');

    const existing = await queryOne<{ id: number; cancelled_at: string | Date | null }>(
      `select id, cancelled_at from event_inscriptions
       where event_id = $1 and member_id = $2`,
      [params.eventId, params.memberId],
    );
    if (existing && !existing.cancelled_at) {
      throw new ConflictError('Ya estás inscripto a este evento');
    }

    if (event.max_attendees !== null) {
      const count = await queryOne<{ count: number }>(
        `select count(*)::int as count from event_inscriptions
         where event_id = $1 and cancelled_at is null`,
        [params.eventId],
      );
      if ((count?.count ?? 0) >= event.max_attendees) {
        throw new ConflictError('El evento no tiene cupo disponible');
      }
    }

    const row = existing
      ? await queryOne<EventInscriptionRow>(
          `update event_inscriptions set
             first_name = $2, last_name = $3, email = $4, phone = $5,
             cancelled_at = null, updated_at = now()
           where id = $1
           returning *`,
          [existing.id, params.firstName, params.lastName, params.email, params.phone],
        )
      : await queryOne<EventInscriptionRow>(
          `insert into event_inscriptions (
             gym_id, event_id, member_id, first_name, last_name, email, phone
           ) values ($1, $2, $3, $4, $5, $6, $7)
           returning *`,
          [
            gymId,
            params.eventId,
            params.memberId,
            params.firstName,
            params.lastName,
            params.email,
            params.phone,
          ],
        );
    if (!row) throw new NotFoundError('Evento no encontrado');
    return mapEventInscription(row);
  });
}

export async function cancelInscription(
  eventId: number,
  memberId: number,
): Promise<boolean> {
  const gymId = await getDefaultGymId();
  const row = await queryOne<{ id: number }>(
    `update event_inscriptions set cancelled_at = now(), updated_at = now()
     where event_id = $1 and member_id = $2 and gym_id = $3 and cancelled_at is null
     returning id`,
    [eventId, memberId, gymId],
  );
  return Boolean(row);
}
