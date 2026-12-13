import type { Request, Response } from 'express';
import {
  gymAppearanceSchema,
  gymReminderSettingsSchema,
  gymUserPasswordResetSchema,
  gymUserUpdateSchema,
  portalSettingsSchema,
} from '../../../shared/schemas';
import { parseBody, parseId } from '../../shared/validation';
import {
  getAppearance,
  getPortal,
  getReminderSettings,
  listAccounts,
  resetAccountPassword,
  setAppearance,
  setPortal,
  setReminderSettings,
  updateAccount,
} from './service';

export async function getPortalSettingsHandler(_request: Request, response: Response): Promise<void> {
  response.json(await getPortal());
}

export async function putPortalSettingsHandler(request: Request, response: Response): Promise<void> {
  const input = parseBody(portalSettingsSchema, request.body);
  response.json(await setPortal(input, request.actor!.id, request.actor!.gymId));
}

export async function getAppearanceHandler(_request: Request, response: Response): Promise<void> {
  response.json(await getAppearance());
}

export async function putAppearanceHandler(request: Request, response: Response): Promise<void> {
  const input = parseBody(gymAppearanceSchema, request.body);
  response.json(await setAppearance(input, request.actor!.id, request.actor!.gymId));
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

export async function resetAccountPasswordHandler(
  request: Request,
  response: Response,
): Promise<void> {
  const id = parseId(request.params.id, 'ID de cuenta');
  const input = parseBody(gymUserPasswordResetSchema, request.body);
  await resetAccountPassword(id, input, request.actor!);
  response.json({ ok: true });
}

export async function getReminderSettingsHandler(
  _request: Request,
  response: Response,
): Promise<void> {
  response.json(await getReminderSettings());
}

export async function putReminderSettingsHandler(
  request: Request,
  response: Response,
): Promise<void> {
  const input = parseBody(gymReminderSettingsSchema, request.body);
  response.json(await setReminderSettings(input, request.actor!));
}
