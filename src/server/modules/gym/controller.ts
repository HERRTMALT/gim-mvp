import type { Request, Response } from 'express';
import { gymUserUpdateSchema, portalSettingsSchema } from '../../../shared/schemas';
import { parseBody, parseId } from '../../shared/validation';
import { getPortal, listAccounts, setPortal, updateAccount } from './service';

export async function getPortalSettingsHandler(_request: Request, response: Response): Promise<void> {
  response.json(await getPortal());
}

export async function putPortalSettingsHandler(request: Request, response: Response): Promise<void> {
  const input = parseBody(portalSettingsSchema, request.body);
  response.json(await setPortal(input, request.actor!.id, request.actor!.gymId));
}

export async function listAccountsHandler(_request: Request, response: Response): Promise<void> {
  response.json({ users: await listAccounts() });
}

export async function updateAccountHandler(request: Request, response: Response): Promise<void> {
  const id = parseId(request.params.id, 'ID de cuenta');
  const input = parseBody(gymUserUpdateSchema, request.body);
  await updateAccount(id, input, request.actor!);
  response.json({ ok: true });
}
