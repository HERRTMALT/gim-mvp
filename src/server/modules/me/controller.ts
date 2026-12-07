import type { Request, Response } from 'express';
import { parseId } from '../../shared/validation';
import { getMyRoutine, getProfile, listMyRoutines } from './service';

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
