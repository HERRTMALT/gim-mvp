import type { Request, Response } from 'express';
import {
  deleteAccountSchema,
  joinGymSchema,
  profileUpdateSchema,
  trainingLogSchema,
  trainingQuerySchema,
} from '../../../shared/schemas';
import { parseBody, parseId } from '../../shared/validation';
import { DEVICE_COOKIE, PENDING_COOKIE } from '../auth/device-cookie';
import { SESSION_COOKIE } from '../auth/service';
import {
  deleteAccount,
  getGymPaymentInfo,
  getMyRoutine,
  getProfile,
  joinGym,
  leaveGym,
  listAvailableGyms,
  listMyRoutines,
  listTraining,
  logTraining,
  removeTraining,
  updateProfile,
} from './service';

export async function profile(request: Request, response: Response): Promise<void> {
  response.json({ profile: await getProfile(request.actor!) });
}

export async function routines(request: Request, response: Response): Promise<void> {
  response.json({ routines: await listMyRoutines(request.actor!) });
}

export async function routine(request: Request, response: Response): Promise<void> {
  const id = parseId(request.params.id);
  response.json({ routine: await getMyRoutine(request.actor!, id) });
}

export async function training(request: Request, response: Response): Promise<void> {
  const query = parseBody(trainingQuerySchema, request.query);
  response.json({ logs: await listTraining(request.actor!, query) });
}

export async function createTraining(request: Request, response: Response): Promise<void> {
  const input = parseBody(trainingLogSchema, request.body);
  response.status(201).json({ log: await logTraining(request.actor!, input) });
}

export async function deleteTraining(request: Request, response: Response): Promise<void> {
  const id = parseId(request.params.id, 'registro');
  await removeTraining(request.actor!, id);
  response.status(204).end();
}

export async function patchProfile(request: Request, response: Response): Promise<void> {
  const input = parseBody(profileUpdateSchema, request.body);
  response.json({ profile: await updateProfile(request.actor!, input) });
}

export async function availableGyms(_request: Request, response: Response): Promise<void> {
  response.json({ gyms: await listAvailableGyms() });
}

export async function postJoinGym(request: Request, response: Response): Promise<void> {
  const input = parseBody(joinGymSchema, request.body);
  response.json(await joinGym(request.actor!, input));
}

export async function postLeaveGym(request: Request, response: Response): Promise<void> {
  response.json(await leaveGym(request.actor!));
}

export async function deleteMyAccount(request: Request, response: Response): Promise<void> {
  const input = parseBody(deleteAccountSchema, request.body);
  await deleteAccount(request.actor!, input);
  response.clearCookie(SESSION_COOKIE, { path: '/' });
  response.clearCookie(DEVICE_COOKIE, { path: '/' });
  response.clearCookie(PENDING_COOKIE, { path: '/' });
  response.json({ ok: true });
}

export async function paymentInfo(request: Request, response: Response): Promise<void> {
  response.json(await getGymPaymentInfo(request.actor!));
}
