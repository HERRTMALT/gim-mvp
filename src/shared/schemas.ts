import { z } from 'zod';
import {
  CONDITIONS,
  EQUIPMENT,
  EVENT_STATUSES,
  FOOTBALL_SEASONS,
  GOALS,
  LEVELS,
  MEMBER_STATUSES,
  SPORTS,
  THEME_ACCENTS,
} from './types';

const dateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Usá el formato AAAA-MM-DD');

const optionalText = z.string().trim().max(2000).optional().default('');

const emailInput = z
  .string()
  .trim()
  .toLowerCase()
  .email('Ingresá un email válido')
  .max(200);

const passwordInput = z.string().min(8, 'La contraseña debe tener al menos 8 caracteres').max(200);

export const loginSchema = z.object({
  email: emailInput,
  password: z.string().min(1, 'Ingresá la contraseña').max(200),
});

export const loginVerifySchema = z.object({
  token: z.string().min(20).max(300),
});

export const registerSchema = z.object({
  firstName: z.string().trim().min(1, 'El nombre es obligatorio').max(80),
  lastName: z.string().trim().min(1, 'El apellido es obligatorio').max(80),
  email: emailInput,
  password: passwordInput,
  dni: z.string().trim().max(30).optional().default(''),
  phone: z.string().trim().max(40).optional().default(''),
});

const gymPlanSchema = z.enum(['basic', 'premium']);
const gymStatusSchema = z.enum(['trial', 'active', 'suspended']);

export const adminCreateSchema = z.object({
  email: emailInput,
  password: passwordInput,
  gymId: z.number().int().positive(),
});

const gymBaseSchema = z.object({
  name: z.string().trim().min(2, 'El nombre es obligatorio').max(120),
  slug: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Usá solo minúsculas, números y guiones'),
  plan: gymPlanSchema.default('basic'),
  status: gymStatusSchema.default('trial'),
  monthlyPriceCents: z.number().int().min(0).max(100_000_000).default(0),
  graceDays: z.number().int().min(0).max(90).default(5),
  contactName: z.string().trim().max(120).optional().default(''),
  contactEmail: z.string().trim().max(200).optional().default(''),
  contactPhone: z.string().trim().max(40).optional().default(''),
  notes: z.string().trim().max(2000).optional().default(''),
});

export const gymCreateSchema = gymBaseSchema
  .extend({
    // Opcional: crea admin inicial junto al gimnasio.
    adminEmail: z.string().trim().email('Email inválido').optional(),
    adminPassword: passwordInput.optional(),
  })
  .refine((v) => Boolean(v.adminEmail) === Boolean(v.adminPassword), {
    message: 'Para crear el admin inicial completá email y contraseña',
    path: ['adminEmail'],
  });

const gymUpdateBaseSchema = z.object({
  name: z.string().trim().min(2, 'El nombre es obligatorio').max(120),
  slug: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Usá solo minúsculas, números y guiones'),
  plan: gymPlanSchema,
  status: gymStatusSchema,
  monthlyPriceCents: z.number().int().min(0).max(100_000_000),
  graceDays: z.number().int().min(0).max(90),
  contactName: z.string().trim().max(120),
  contactEmail: z.string().trim().max(200),
  contactPhone: z.string().trim().max(40),
  notes: z.string().trim().max(2000),
});

export const gymUpdateSchema = gymUpdateBaseSchema.partial().refine(
  (value) => Object.keys(value).length > 0,
  { message: 'Indicá qué querés cambiar del gimnasio' },
);

export const gymStatusSchemaInput = z.object({ status: gymStatusSchema });

export const adminUpdateSchema = z
  .object({
    email: emailInput.optional(),
    status: z.enum(['active', 'disabled']).optional(),
    mustChangePassword: z.boolean().optional(),
    password: passwordInput.optional(),
    gymId: z.number().int().positive().optional(),
  })
  .refine(
    (value) =>
      value.email !== undefined ||
      value.status !== undefined ||
      value.mustChangePassword !== undefined ||
      value.password !== undefined ||
      value.gymId !== undefined,
    { message: 'Indicá qué querés cambiar de la cuenta' },
  );

export const subscriptionPaymentSchema = z
  .object({
    periodStart: dateString,
    periodEnd: dateString,
    amountCents: z.number().int().min(0).max(100_000_000),
    method: z.enum(['transfer', 'cash', 'card', 'other']).default('transfer'),
    reference: z.string().trim().max(120).optional().default(''),
    notes: z.string().trim().max(500).optional().default(''),
  })
  .refine((value) => value.periodEnd >= value.periodStart, {
    message: 'El período no es válido',
    path: ['periodEnd'],
  });

export const subscriptionPaymentUpdateSchema = subscriptionPaymentSchema;

export const subscriptionPaymentVoidSchema = z.object({
  reason: z.string().trim().min(3, 'Ingresá el motivo').max(300),
});

export const paymentInfoSchema = z.object({
  alias: z.string().trim().max(80).optional().default(''),
  cbu: z.string().trim().max(40).optional().default(''),
  holder: z.string().trim().max(120).optional().default(''),
  notes: z.string().trim().max(500).optional().default(''),
});

export const portalSettingsSchema = z.object({
  enabled: z.boolean(),
  password: passwordInput.optional(),
});

export const gymAppearanceSchema = z
  .object({
    themeAccent: z.enum(THEME_ACCENTS).optional(),
    adminDisplayName: z.string().trim().max(80, 'Usá como máximo 80 caracteres').optional(),
  })
  .refine(
    (value) => value.themeAccent !== undefined || value.adminDisplayName !== undefined,
    { message: 'Indicá qué querés cambiar de la apariencia' },
  );

export const profileUpdateSchema = z.object({
  firstName: z.string().trim().min(1, 'Ingresá tu nombre').max(80),
  lastName: z.string().trim().min(1, 'Ingresá tu apellido').max(80),
  phone: z.string().trim().max(40).optional().default(''),
  dni: z.string().trim().max(30).optional().default(''),
});

export const joinGymSchema = z.object({
  gymId: z.number().int().positive('Elegí un gimnasio'),
  portalPassword: z.string().min(1, 'Ingresá la contraseña del gimnasio').max(200),
});

export const deleteAccountSchema = z.object({
  password: z.string().min(1, 'Ingresá tu contraseña actual').max(200),
});

export const passwordResetRequestSchema = z.object({
  email: emailInput,
});

export const passwordResetConfirmSchema = z.object({
  token: z.string().trim().min(20, 'El enlace no es válido').max(300),
  password: passwordInput,
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Ingresá tu contraseña actual').max(200),
  newPassword: passwordInput,
});

export const gymUserUpdateSchema = z
  .object({
    status: z.enum(['active', 'disabled']).optional(),
    mustChangePassword: z.boolean().optional(),
  })
  .refine((value) => value.status !== undefined || value.mustChangePassword !== undefined, {
    message: 'Indicá qué querés cambiar de la cuenta',
  });

export const gymUserPasswordResetSchema = z.object({
  password: passwordInput,
});

export const gymReminderSettingsSchema = z.object({
  enabled: z.boolean(),
  daysBefore: z.number().int().min(1, 'Mínimo 1 día').max(30, 'Máximo 30 días'),
});

export const healthInputSchema = z.object({
  conditions: z.array(z.enum(CONDITIONS)).default([]),
  injuries: optionalText,
  medications: optionalText,
  medicalClearance: z.boolean().default(false),
  medicalClearanceExpiresOn: dateString.nullable().optional().default(null),
  consentSigned: z.boolean().default(false),
  notes: optionalText,
});

export const memberInputSchema = z.object({
  firstName: z.string().trim().min(1, 'El nombre es obligatorio').max(80),
  lastName: z.string().trim().min(1, 'El apellido es obligatorio').max(80),
  dni: z.string().trim().max(30).optional().default(''),
  birthDate: dateString.nullable().optional().default(null),
  phone: z.string().trim().max(40).optional().default(''),
  email: z.string().trim().max(120).optional().default(''),
  address: z.string().trim().max(200).optional().default(''),
  emergencyName: z.string().trim().max(120).optional().default(''),
  emergencyPhone: z.string().trim().max(40).optional().default(''),
  notes: z.string().trim().max(2000).optional().default(''),
  status: z.enum(MEMBER_STATUSES).optional().default('active'),
  health: healthInputSchema.default({
    conditions: [],
    injuries: '',
    medications: '',
    medicalClearance: false,
    medicalClearanceExpiresOn: null,
    consentSigned: false,
    notes: '',
  }),
});

export const memberUpdateSchema = memberInputSchema.partial();

export const planUpdateSchema = z.object({
  priceCents: z.number().int().min(0).max(100_000_000),
});

export const membershipInputSchema = z
  .object({
    planId: z.number().int().positive(),
    startsOn: dateString,
    endsOn: dateString,
    notes: z.string().trim().max(500).optional().default(''),
    amountCents: z.number().int().min(0).max(100_000_000).optional(),
  })
  .refine((value) => value.endsOn >= value.startsOn, {
    message: 'La fecha de fin no puede ser anterior al inicio',
    path: ['endsOn'],
  });

export const quickDayPassSchema = z.object({
  firstName: z.string().trim().min(1, 'El nombre es obligatorio').max(80),
  lastName: z.string().trim().max(80).optional().default(''),
  dni: z.string().trim().max(30).optional().default(''),
  phone: z.string().trim().max(40).optional().default(''),
  date: dateString.optional(),
  amountCents: z.number().int().min(0).max(100_000_000).optional(),
  notes: z.string().trim().max(500).optional().default(''),
});

export const memberDayPassSchema = z.object({
  date: dateString.optional(),
  amountCents: z.number().int().min(0).max(100_000_000).optional(),
  notes: z.string().trim().max(500).optional().default(''),
});

export const membershipVoidSchema = z.object({
  reason: z.string().trim().min(3, 'Indicá el motivo').max(300),
});

export const memberMergeSchema = z.object({
  sourceMemberId: z.number().int().positive(),
});

export const memberImportSchema = z.object({
  content: z
    .string()
    .min(1, 'El archivo está vacío')
    .max(2_000_000, 'El archivo supera el límite de 2 MB'),
  dryRun: z.boolean().optional().default(true),
  fileName: z.string().trim().max(255).optional(),
});

export const routineInputSchema = z.object({
  goal: z.enum(GOALS),
  level: z.enum(LEVELS),
  daysPerWeek: z.number().int().min(2).max(5),
  sessionMinutes: z.number().int().min(30).max(120),
  equipment: z.array(z.enum(EQUIPMENT)).min(1, 'Elegí al menos un equipamiento'),
  sport: z.enum(SPORTS).default('none'),
  footballSeason: z.enum(FOOTBALL_SEASONS).default('off_season'),
  age: z.number().int().min(10).max(100).optional(),
  weightKg: z.number().min(25).max(300).optional(),
  heightCm: z.number().min(100).max(250).optional(),
  conditions: z.array(z.enum(CONDITIONS)).default([]),
  injuries: optionalText,
  medicalClearance: z.boolean().default(false),
  parq: z.array(z.string()).default([]),
  notes: optionalText,
  seed: z.number().int().optional(),
});

export const plannedExerciseSchema = z.object({
  exerciseId: z.number().int().positive().nullable().default(null),
  name: z.string().trim().min(1).max(120),
  pattern: z.string().trim().min(1).max(60),
  sets: z.number().int().min(1).max(10),
  reps: z.string().trim().min(1).max(40),
  restSec: z.number().int().min(0).max(600),
  rpe: z.number().min(1).max(10).nullable().default(null),
  notes: z.string().trim().max(500).optional().default(''),
});

export const routineBlockSchema = z.object({
  type: z.enum(['main', 'accessory', 'conditioning']),
  exercises: z.array(plannedExerciseSchema),
});

export const routineDaySchema = z.object({
  name: z.string().trim().min(1).max(120),
  focus: z.array(z.string().trim().max(80)).default([]),
  warmup: z.array(z.string().trim().max(300)).default([]),
  blocks: z.array(routineBlockSchema).min(1),
  cooldown: z.array(z.string().trim().max(300)).default([]),
  notes: z.string().trim().max(1000).optional().default(''),
});

export const routinePlanSchema = z.object({
  summary: z.object({
    goal: z.enum(GOALS),
    goalLabel: z.string(),
    level: z.enum(LEVELS),
    levelLabel: z.string(),
    daysPerWeek: z.number().int(),
    sessionMinutes: z.number().int(),
    sport: z.enum(SPORTS),
    sportLabel: z.string(),
    equipment: z.array(z.enum(EQUIPMENT)),
  }),
  days: z.array(routineDaySchema).min(1).max(7),
  progression: z.string().trim().min(1).max(3000),
  disclaimer: z.string().trim().min(1).max(3000),
});

export const routineSaveSchema = z.object({
  input: routineInputSchema,
  plan: routinePlanSchema.optional(),
});

export const routineUpdateSchema = z.object({
  plan: routinePlanSchema,
});

export const trainingLogSchema = z.object({
  routineId: z.number().int().positive(),
  dayIndex: z.number().int().min(0).max(6),
  performedOn: dateString.optional(),
  durationMinutes: z.number().int().min(0).max(600).optional(),
  notes: z.string().trim().max(500).optional().default(''),
});

export const trainingQuerySchema = z
  .object({
    from: dateString.optional(),
    to: dateString.optional(),
  })
  .refine(
    (value) => {
      if (!value.from || !value.to) return true;
      const days = (Date.parse(value.to) - Date.parse(value.from)) / 86_400_000;
      return days >= 0 && days <= 366;
    },
    { message: 'El rango de fechas no es válido', path: ['to'] },
  );

export const paginationSchema = z.object({
  limit: z.coerce.number().int().min(1, 'El límite debe ser mayor a 0').max(100, 'El límite máximo es 100').default(25),
  offset: z.coerce.number().int().min(0, 'El desplazamiento no puede ser negativo').default(0),
});

export const membersQuerySchema = paginationSchema.extend({
  q: z.string().trim().max(200).default(''),
  status: z.enum(MEMBER_STATUSES).optional(),
  membership: z.enum(['missing']).optional(),
});

export const auditScopeSchema = z.object({
  gymId: z.coerce.number().int().positive().optional(),
});

export const auditQuerySchema = auditScopeSchema.extend({
  action: z.string().trim().min(1).max(120).optional(),
  actorId: z.coerce.number().int().positive().optional(),
  from: dateString.optional(),
  to: dateString.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export const eventInputSchema = z.object({
  title: z.string().trim().min(3, 'El título debe tener al menos 3 caracteres').max(120),
  description: z.string().trim().max(2000).optional().default(''),
  eventAt: z
    .string()
    .datetime({ offset: true, message: 'Ingresá la fecha y hora del evento' }),
  maxAttendees: z.number().int().positive().max(10_000).nullable().optional().default(null),
});

export const eventStatusSchema = z.object({
  status: z.enum(EVENT_STATUSES),
});

// Reglas heredadas de form-refaccionado: nombre/apellido >= 3, email válido,
// teléfono con 8 a 20 dígitos, espacios, + o -.
export const inscriptionInputSchema = z.object({
  firstName: z.string().trim().min(3, 'El nombre debe tener al menos 3 caracteres').max(80),
  lastName: z.string().trim().min(3, 'El apellido debe tener al menos 3 caracteres').max(80),
  email: emailInput,
  phone: z
    .string()
    .trim()
    .regex(/^[\d\s+-]{8,20}$/, 'Ingresá un teléfono válido de 8 a 20 caracteres'),
});

export type TrainingLogInput = z.infer<typeof trainingLogSchema>;
export type TrainingQueryInput = z.infer<typeof trainingQuerySchema>;
export type AuditQueryInput = z.infer<typeof auditQuerySchema>;
export type PaginationInput = z.infer<typeof paginationSchema>;
export type MembersQueryInput = z.infer<typeof membersQuerySchema>;
export type EventInput = z.infer<typeof eventInputSchema>;
export type EventStatusInput = z.infer<typeof eventStatusSchema>;
export type InscriptionInput = z.infer<typeof inscriptionInputSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type LoginVerifyInput = z.infer<typeof loginVerifySchema>;
export type RegisterInput = z.infer<typeof registerSchema>;
export type AdminCreateInput = z.infer<typeof adminCreateSchema>;
export type GymCreateInput = z.infer<typeof gymCreateSchema>;
export type GymUpdateInput = z.infer<typeof gymUpdateSchema>;
export type GymStatusInput = z.infer<typeof gymStatusSchemaInput>;
export type AdminUpdateInput = z.infer<typeof adminUpdateSchema>;
export type SubscriptionPaymentInput = z.infer<typeof subscriptionPaymentSchema>;
export type SubscriptionPaymentUpdateInput = z.infer<typeof subscriptionPaymentUpdateSchema>;
export type SubscriptionPaymentVoidInput = z.infer<typeof subscriptionPaymentVoidSchema>;
export type PaymentInfoInput = z.infer<typeof paymentInfoSchema>;
export type PortalSettingsInput = z.infer<typeof portalSettingsSchema>;
export type GymAppearanceInput = z.infer<typeof gymAppearanceSchema>;
export type ProfileUpdateInput = z.infer<typeof profileUpdateSchema>;
export type JoinGymInput = z.infer<typeof joinGymSchema>;
export type DeleteAccountInput = z.infer<typeof deleteAccountSchema>;
export type PasswordResetRequestInput = z.infer<typeof passwordResetRequestSchema>;
export type PasswordResetConfirmInput = z.infer<typeof passwordResetConfirmSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type GymUserUpdateInput = z.infer<typeof gymUserUpdateSchema>;
export type GymUserPasswordResetInput = z.infer<typeof gymUserPasswordResetSchema>;
export type GymReminderSettingsInput = z.infer<typeof gymReminderSettingsSchema>;
export type MembershipVoidInput = z.infer<typeof membershipVoidSchema>;
export type MemberMergeInput = z.infer<typeof memberMergeSchema>;
export type MemberInput = z.infer<typeof memberInputSchema>;
export type MemberUpdateInput = z.infer<typeof memberUpdateSchema>;
export type HealthInput = z.infer<typeof healthInputSchema>;
export type MembershipInput = z.infer<typeof membershipInputSchema>;
export type RoutineInputPayload = z.infer<typeof routineInputSchema>;
export type RoutinePlanPayload = z.infer<typeof routinePlanSchema>;
