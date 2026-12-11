import pino from 'pino';
import { env } from '../config/env';

const log = pino({ level: env.LOG_LEVEL });

const BREVO_TIMEOUT_MS = 8_000;

type MailMessage = {
  to: string;
  subject: string;
  html: string;
  text?: string;
  tags?: string[];
};

export type MailResult =
  | { ok: true; messageId?: string }
  | { ok: false; reason: 'not_configured' | 'rejected' | 'network'; status?: number };

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/**
 * Envía un email por la API HTTP de Brevo. Si no hay proveedor configurado
 * devuelve `not_configured` sin romper el flujo; el llamador decide si eso es
 * un error (en producción las variables son obligatorias). Nunca loguea el
 * cuerpo: el email de reseteo contiene el token.
 */
export async function sendMail(message: MailMessage): Promise<MailResult> {
  if (!env.BREVO_API_KEY || !env.EMAIL_FROM) {
    log.info({ to: message.to, subject: message.subject }, 'Email omitido: proveedor no configurado');
    return { ok: false, reason: 'not_configured' };
  }

  try {
    const response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      signal: AbortSignal.timeout(BREVO_TIMEOUT_MS),
      headers: {
        'api-key': env.BREVO_API_KEY,
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({
        sender: { email: env.EMAIL_FROM, name: env.EMAIL_FROM_NAME ?? env.GYM_NAME },
        to: [{ email: message.to }],
        subject: message.subject,
        htmlContent: message.html,
        ...(message.text ? { textContent: message.text } : {}),
        ...(message.tags ? { tags: message.tags } : {}),
      }),
    });

    if (!response.ok) {
      log.error({ status: response.status, to: message.to }, 'Brevo rechazó el envío');
      return { ok: false, reason: 'rejected', status: response.status };
    }

    let messageId: string | undefined;
    try {
      const body = (await response.json()) as { messageId?: string };
      messageId = body?.messageId;
    } catch {
      // Brevo puede responder 201 sin cuerpo JSON; el envío ya fue aceptado.
    }
    return { ok: true, messageId };
  } catch (error) {
    log.error({ err: error, to: message.to }, 'No pudimos contactar a Brevo');
    return { ok: false, reason: 'network' };
  }
}

export function sendPasswordResetEmail(
  to: string,
  resetUrl: string,
  gymName: string,
): Promise<MailResult> {
  const name = escapeHtml(gymName);
  const url = escapeHtml(resetUrl);
  return sendMail({
    to,
    subject: `Recuperá tu contraseña — ${gymName}`,
    html: `
      <p>Recibimos un pedido para restablecer tu contraseña en <strong>${name}</strong>.</p>
      <p><a href="${url}">Crear una contraseña nueva</a></p>
      <p>El enlace vence en 1 hora y se puede usar una sola vez. Si no pediste el cambio, ignorá este email.</p>
    `,
    text: `Recibimos un pedido para restablecer tu contraseña en ${gymName}.\n\nCrear una contraseña nueva: ${resetUrl}\n\nEl enlace vence en 1 hora y se puede usar una sola vez. Si no pediste el cambio, ignorá este email.`,
    tags: ['password-reset'],
  });
}

/** Envío de prueba para validar proveedor, remitente y dominio desde el runbook. */
export function sendTestEmail(to: string): Promise<MailResult> {
  return sendMail({
    to,
    subject: `Prueba de email — ${env.GYM_NAME}`,
    html: `<p>Este es un email de prueba de <strong>${escapeHtml(env.GYM_NAME)}</strong>. Si lo ves, Brevo y el remitente están configurados.</p>`,
    text: `Este es un email de prueba de ${env.GYM_NAME}. Si lo ves, Brevo y el remitente están configurados.`,
    tags: ['smoke-test'],
  });
}
