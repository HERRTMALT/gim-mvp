import pino from 'pino';
import { env } from '../../config/env';
import { recordAudit } from '../audit/repository';
import { findUserByEmail } from '../auth/repository';
import type { BrevoEvent } from './schema';

const log = pino({ level: env.LOG_LEVEL });

// Eventos que indican que el correo no llegó al destinatario. Se registran en
// auditoría para poder detectar cuentas con email inválido sin exponer el
// contenido del mensaje ni tokens.
const DELIVERY_FAILURE_EVENTS = new Set([
  'hard_bounce',
  'invalid_email',
  'blocked',
  'spam',
  'error',
]);

export async function handleBrevoEvent(event: BrevoEvent): Promise<void> {
  if (!DELIVERY_FAILURE_EVENTS.has(event.event)) return;

  const user = await findUserByEmail(event.email);
  if (!user) {
    // No logueamos el email: puede ser PII y no hay cuenta que corregir.
    log.info({ event: event.event }, 'Evento de Brevo para un email sin cuenta');
    return;
  }

  await recordAudit({
    actorId: null,
    gymId: user.gym_id,
    action: 'email.delivery_failed',
    entityType: 'user',
    entityId: user.id,
    metadata: { event: event.event, reason: event.reason ?? '' },
  });
}
