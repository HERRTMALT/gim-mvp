import { timingSafeEqual } from 'node:crypto';
import type { Request, Response } from 'express';
import { env } from '../../config/env';
import { UnauthorizedError } from '../../shared/errors';
import { parseBody } from '../../shared/validation';
import { brevoEventSchema } from './schema';
import { handleBrevoEvent } from './service';

function tokenMatches(authorization: string | undefined): boolean {
  const expected = env.BREVO_WEBHOOK_TOKEN;
  if (!expected || !authorization?.startsWith('Bearer ')) return false;

  const provided = authorization.slice('Bearer '.length).trim();
  if (!provided) return false;

  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function receiveBrevoEvent(request: Request, response: Response): Promise<void> {
  if (!tokenMatches(request.headers.authorization)) {
    throw new UnauthorizedError('Webhook no autorizado');
  }

  const event = parseBody(brevoEventSchema, request.body);
  await handleBrevoEvent(event);
  response.status(200).json({ ok: true });
}
