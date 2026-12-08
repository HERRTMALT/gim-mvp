import type { Request, Response } from 'express';
import { eventInputSchema, eventStatusSchema, inscriptionInputSchema } from '../../../shared/schemas';
import { parseBody, parseId } from '../../shared/validation';
import {
  cancelMyInscription,
  changeEventStatus,
  createAdminEvent,
  editAdminEvent,
  getAdminEvent,
  getEventInscriptions,
  getMyEvent,
  inscribe,
  listAdminEvents,
  listMyEvents,
} from './service';

export async function listEvents(_request: Request, response: Response): Promise<void> {
  response.json({ events: await listAdminEvents() });
}

export async function createEvent(request: Request, response: Response): Promise<void> {
  const input = parseBody(eventInputSchema, request.body);
  response.status(201).json({ event: await createAdminEvent(request.actor!, input) });
}

export async function getEvent(request: Request, response: Response): Promise<void> {
  const id = parseId(request.params.id, 'evento');
  response.json({ event: await getAdminEvent(id) });
}

export async function updateEvent(request: Request, response: Response): Promise<void> {
  const id = parseId(request.params.id, 'evento');
  const input = parseBody(eventInputSchema, request.body);
  response.json({ event: await editAdminEvent(id, input) });
}

export async function setStatus(request: Request, response: Response): Promise<void> {
  const id = parseId(request.params.id, 'evento');
  const input = parseBody(eventStatusSchema, request.body);
  response.json({ event: await changeEventStatus(id, input) });
}

export async function inscriptions(request: Request, response: Response): Promise<void> {
  const id = parseId(request.params.id, 'evento');
  response.json({ inscriptions: await getEventInscriptions(id) });
}

export async function listMyEventsHandler(request: Request, response: Response): Promise<void> {
  response.json({ events: await listMyEvents(request.actor!) });
}

export async function getMyEventHandler(request: Request, response: Response): Promise<void> {
  const id = parseId(request.params.id, 'evento');
  response.json({ event: await getMyEvent(request.actor!, id) });
}

export async function createInscription(request: Request, response: Response): Promise<void> {
  const id = parseId(request.params.id, 'evento');
  const input = parseBody(inscriptionInputSchema, request.body);
  response.status(201).json({ inscription: await inscribe(request.actor!, id, input) });
}

export async function cancelInscription(request: Request, response: Response): Promise<void> {
  const id = parseId(request.params.id, 'evento');
  await cancelMyInscription(request.actor!, id);
  response.status(204).end();
}
