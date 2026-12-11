import { z } from 'zod';

/**
 * Payload mínimo de los webhooks transaccionales de Brevo. Se aceptan campos
 * extra con `passthrough()` porque Brevo agrega metadatos que no usamos.
 */
export const brevoEventSchema = z
  .object({
    event: z.string().trim().min(1).max(64),
    email: z.string().trim().email('El email del evento no es válido').max(320),
    'message-id': z.string().max(512).optional(),
    reason: z.string().max(1000).optional(),
    ts_event: z.number().int().optional(),
  })
  .passthrough();

export type BrevoEvent = z.infer<typeof brevoEventSchema>;
