import pino from 'pino';
import { env } from '../config/env';

const log = pino({ level: env.LOG_LEVEL });

type MailMessage = {
  to: string;
  subject: string;
  html: string;
};

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/**
 * Envía un email por la API HTTP de Brevo. Si no hay proveedor configurado,
 * registra el evento (sin contenido) y sigue: el flujo no se rompe.
 */
export async function sendMail(message: MailMessage): Promise<void> {
  if (!env.BREVO_API_KEY || !env.EMAIL_FROM) {
    log.info({ to: message.to, subject: message.subject }, 'Email omitido: proveedor no configurado');
    return;
  }

  try {
    const response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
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
      }),
    });

    if (!response.ok) {
      // Nunca logueamos el cuerpo: el email de reseteo contiene el token.
      log.error({ status: response.status, to: message.to }, 'Brevo rechazó el envío');
    }
  } catch (error) {
    log.error({ err: error, to: message.to }, 'No pudimos contactar a Brevo');
  }
}

export function sendPasswordResetEmail(
  to: string,
  resetUrl: string,
  gymName: string,
): Promise<void> {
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
  });
}
