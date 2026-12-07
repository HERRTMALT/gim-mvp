import type { Request, Response } from 'express';
import { trainingLogSchema, trainingQuerySchema } from '../../../shared/schemas';
import { parseBody, parseId } from '../../shared/validation';
import {
  getMyRoutine,
  getProfile,
  listMyRoutines,
  listTraining,
  logTraining,
  removeTraining,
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
