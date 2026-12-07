import type { Request, Response } from 'express';
import { adminCreateSchema } from '../../../shared/schemas';
import { parseBody } from '../../shared/validation';
import { addAdmin, getAdmins, getGyms } from './service';

export async function gyms(_request: Request, response: Response): Promise<void> {
  response.json({ gyms: await getGyms() });
}

export async function admins(_request: Request, response: Response): Promise<void> {
  response.json({ admins: await getAdmins() });
}

export async function createAdmin(request: Request, response: Response): Promise<void> {
  const input = parseBody(adminCreateSchema, request.body);
  response.status(201).json({ admin: await addAdmin(input, request.actor!.id) });
}
