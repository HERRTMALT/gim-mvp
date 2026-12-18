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

/** Recordatorio de cuota por vencer (I14). */
export function sendMembershipReminderEmail(
  to: string,
  gymName: string,
  memberName: string,
  planName: string,
  endsOn: string,
): Promise<MailResult> {
  const name = escapeHtml(gymName);
  const member = escapeHtml(memberName);
  const plan = escapeHtml(planName);
  const date = escapeHtml(endsOn);
  return sendMail({
    to,
    subject: `Tu cuota vence el ${endsOn} — ${gymName}`,
    html: `
      <p>Hola ${member},</p>
      <p>Tu cuota de <strong>${plan}</strong> en <strong>${name}</strong> vence el <strong>${date}</strong>.</p>
      <p>Acercate al gimnasio para renovarla y no perder el acceso.</p>
    `,
    text: `Hola ${memberName},\n\nTu cuota de ${planName} en ${gymName} vence el ${endsOn}.\n\nAcercate al gimnasio para renovarla y no perder el acceso.`,
    tags: ['membership-reminder'],
  });
}

/** Confirmación de inscripción a un evento (I14). */
export function sendInscriptionConfirmationEmail(
  to: string,
  gymName: string,
  memberName: string,
  eventTitle: string,
  eventAt: string,
): Promise<MailResult> {
  const name = escapeHtml(gymName);
  const member = escapeHtml(memberName);
  const title = escapeHtml(eventTitle);
  const date = escapeHtml(eventAt);
  return sendMail({
    to,
    subject: `Inscripción confirmada: ${eventTitle}`,
    html: `
      <p>Hola ${member},</p>
      <p>Quedaste inscripto/a en <strong>${title}</strong> de <strong>${name}</strong>.</p>
      <p>Fecha y hora: <strong>${date}</strong>.</p>
    `,
    text: `Hola ${memberName},\n\nQuedaste inscripto/a en ${eventTitle} de ${gymName}.\n\nFecha y hora: ${eventAt}.`,
    tags: ['event-inscription'],
  });
}

/** Aviso de pago de suscripción del gimnasio (B6). */
export function sendGymBillingEmail(
  to: string,
  gymName: string,
  kind: 'due_soon' | 'suspended',
  paidUntil: string | null,
  graceDays: number,
): Promise<MailResult> {
  const name = escapeHtml(gymName);
  const until = paidUntil ? escapeHtml(paidUntil) : '—';
  const subject =
    kind === 'due_soon'
      ? `Tu suscripción vence pronto — ${gymName}`
      : `Servicio suspendido por falta de pago — ${gymName}`;
  const body =
    kind === 'due_soon'
      ? `<p>La suscripción de <strong>${name}</strong> vence el <strong>${until}</strong>. Pagá antes del vencimiento para evitar la suspensión.</p>`
      : `<p>La suscripción de <strong>${name}</strong> venció (pago hasta <strong>${until}</strong>, gracia de ${graceDays} días) y el servicio fue suspendido. Regularizá el pago para reactivarlo.</p>`;
  const text =
    kind === 'due_soon'
      ? `La suscripción de ${gymName} vence el ${paidUntil ?? '—'}. Pagá antes del vencimiento para evitar la suspensión.`
      : `La suscripción de ${gymName} venció (pago hasta ${paidUntil ?? '—'}, gracia de ${graceDays} días) y el servicio fue suspendido. Regularizá el pago para reactivarlo.`;
  return sendMail({ to, subject, html: body, text, tags: ['gym-billing'] });
}

export function sendLoginVerificationEmail(
  to: string,
  verifyUrl: string,
  userAgent: string,
): Promise<MailResult> {
  const url = escapeHtml(verifyUrl);
  const ua = escapeHtml(userAgent || 'Dispositivo desconocido');
  return sendMail({
    to,
    subject: 'Confirmá tu inicio de sesión',
    html: `
      <p>Detectamos un inicio de sesión en un dispositivo nuevo.</p>
      <p><strong>Dispositivo:</strong> ${ua}</p>
      <p><a href="${url}">Confirmar inicio de sesión</a></p>
      <p>El enlace vence en 15 minutos y se puede usar una sola vez. Si no fuiste vos, cambiá tu contraseña.</p>
    `,
    text: `Detectamos un inicio de sesión en un dispositivo nuevo.

Dispositivo: ${userAgent || 'Dispositivo desconocido'}

Confirmar inicio de sesión: ${verifyUrl}

El enlace vence en 15 minutos y se puede usar una sola vez. Si no fuiste vos, cambiá tu contraseña.`,
    tags: ['login-verification'],
  });
}
