import 'dotenv/config';
import { z } from 'zod';

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    APP_URL: z.string().min(1).default('http://localhost:5173'),
    // Cadena de conexión de PostgreSQL (Supabase en producción).
    // En Vercel usá el Transaction pooler (puerto 6543); en local, Session pooler.
    DATABASE_URL: z.string().min(1, 'DATABASE_URL es obligatoria'),
    // `true`/`false` para forzar SSL. Si no se define, se detecta por host:
    // localhost sin SSL y Supabase con SSL (certificado no validado).
    DATABASE_SSL: z.enum(['true', 'false']).optional(),
    COOKIE_SECURE: z.enum(['true', 'false']).optional(),
    SESSION_SECRET: z.string().min(32, 'SESSION_SECRET debe tener al menos 32 caracteres'),
    OWNER_EMAIL: z
      .string()
      .trim()
      .toLowerCase()
      .email('OWNER_EMAIL debe ser un email válido')
      .default('admin@gimnasio.local'),
    OWNER_PASSWORD_HASH: z.string().optional(),
    OWNER_PASSWORD: z.string().optional(),
    // Cuenta inicial de plataforma (admin-general). Opcional: si no se define,
    // el super_admin se crea luego desde la base o con un script.
    SUPER_ADMIN_EMAIL: z
      .string()
      .trim()
      .toLowerCase()
      .email('SUPER_ADMIN_EMAIL debe ser un email válido')
      .optional(),
    SUPER_ADMIN_PASSWORD_HASH: z.string().optional(),
    SUPER_ADMIN_PASSWORD: z.string().optional(),
    GYM_NAME: z.string().min(1).default('Gimnasio'),    GYM_SLUG: z
      .string()
      .min(1)
      .regex(/^[a-z0-9-]+$/, 'GYM_SLUG solo puede tener minúsculas, números y guiones')
      .default('default'),
    GYM_PHONE: z.string().optional().default(''),
    GYM_ADDRESS: z.string().optional().default(''),
    // Token que protege los endpoints de cron (recordatorios). Vercel lo envía
    // como `Authorization: Bearer <CRON_SECRET>`. Sin él, en producción el
    // endpoint responde 503.
    CRON_SECRET: z.string().min(16).optional(),
    // Vercel define `TZ=:UTC` en el runtime y no permite sobreescribirla desde
    // el dashboard, por eso el prefijo `:` se limpia y `APP_TZ` tiene prioridad.
    TZ: z
      .string()
      .default('America/Argentina/Buenos_Aires')
      .transform((value) => value.replace(/^:/, '').trim() || 'America/Argentina/Buenos_Aires'),
    APP_TZ: z.string().optional(),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
    // Brevo (API HTTP) para emails transaccionales. En producción son
    // obligatorias: sin proveedor, la recuperación de contraseña no funciona.
    BREVO_API_KEY: z.string().optional(),
    EMAIL_FROM: z.string().trim().email('EMAIL_FROM debe ser un email válido').optional(),
    EMAIL_FROM_NAME: z.string().trim().min(1).optional(),
    // Token que Brevo envía en `Authorization: Bearer ...` al webhook de rebotes.
    BREVO_WEBHOOK_TOKEN: z.string().min(16).optional(),
  })
  .refine((value) => Boolean(value.OWNER_PASSWORD_HASH || value.OWNER_PASSWORD), {
    message: 'Configurá OWNER_PASSWORD_HASH o OWNER_PASSWORD',
    path: ['OWNER_PASSWORD'],
  })
  .superRefine((value, ctx) => {
    if (value.NODE_ENV !== 'production') return;
    const required = [
      ['BREVO_API_KEY', 'Falta BREVO_API_KEY: sin ella no se envían emails de recuperación'],
      ['EMAIL_FROM', 'Falta EMAIL_FROM: es el remitente verificado en Brevo'],
      ['BREVO_WEBHOOK_TOKEN', 'Falta BREVO_WEBHOOK_TOKEN: protege el webhook de rebotes'],
    ] as const;
    for (const [key, message] of required) {
      if (!value[key]) ctx.addIssue({ code: 'custom', path: [key], message });
    }
  });

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Configuración inválida (.env):');
  console.error(parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
export const isProduction = env.NODE_ENV === 'production';
// Por defecto la cookie es Secure en producción. Se puede desactivar para
// pruebas locales por HTTP con COOKIE_SECURE=false.
export const cookieSecure = env.COOKIE_SECURE
  ? env.COOKIE_SECURE === 'true'
  : isProduction;
export const ownerPassword = env.OWNER_PASSWORD ?? '';
export const ownerPasswordHash = env.OWNER_PASSWORD_HASH ?? '';
export const allowedOrigins = new Set(
  [env.APP_URL, 'http://localhost:3000', 'http://localhost:5173', 'http://127.0.0.1:5173'].filter(
    Boolean,
  ),
);
