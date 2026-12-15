import { env } from '../../config/env';
import { execute, queryOne, transaction } from './index';
import { hashPassword } from '../../modules/auth/password';
import { EXERCISES } from '../../domain/routines/exercises';

const PLANS = [
  { name: 'Pase por día', daysPerWeek: 1, priceCents: 5_000 },
  { name: 'Plan 2 días', daysPerWeek: 2, priceCents: 25_000 },
  { name: 'Plan 3 días', daysPerWeek: 3, priceCents: 30_000 },
  { name: 'Plan 4 días', daysPerWeek: 4, priceCents: 35_000 },
  { name: 'Plan 5 días', daysPerWeek: 5, priceCents: 40_000 },
];

type SeedUser = {
  email: string;
  role: 'super_admin' | 'admin';
  gymId: number | null;
  password: string | undefined;
  passwordHash: string | undefined;
};

/**
 * Crea la cuenta si el email no existe. No pisa contraseñas ya establecidas.
 */
async function ensureUser(user: SeedUser): Promise<void> {
  const existing = await queryOne<{ id: number }>(
    'SELECT id FROM users WHERE lower(email) = lower($1)',
    [user.email],
  );
  if (existing) return;

  const passwordHash = user.passwordHash || hashPassword(user.password ?? '');
  await execute(
    `INSERT INTO users (gym_id, email, password_hash, role, status, must_change_password)
     VALUES ($1, $2, $3, $4, 'active', false)`,
    [user.gymId, user.email, passwordHash, user.role],
  );
}

/**
 * Seed idempotente: crea el gimnasio por defecto (mientras la app siga siendo
 * single-tenant), sus planes y el catálogo global de ejercicios.
 */
export async function seedDatabase(): Promise<void> {
  const gym = await queryOne<{ id: number }>(
    `INSERT INTO gyms (name, slug, status, contact_phone)
     VALUES ($1, $2, 'active', $3)
     ON CONFLICT (slug) DO UPDATE SET
       name = excluded.name,
       contact_phone = excluded.contact_phone
     RETURNING id`,
    [env.GYM_NAME, env.GYM_SLUG, env.GYM_PHONE],
  );

  const gymId = gym!.id;

  // El dueño actual pasa a ser admin del gimnasio por defecto.
  await ensureUser({
    email: env.OWNER_EMAIL,
    role: 'admin',
    gymId,
    password: env.OWNER_PASSWORD,
    passwordHash: env.OWNER_PASSWORD_HASH,
  });

  // admin-general opcional, sin gimnasio.
  if (env.SUPER_ADMIN_EMAIL) {
    await ensureUser({
      email: env.SUPER_ADMIN_EMAIL,
      role: 'super_admin',
      gymId: null,
      password: env.SUPER_ADMIN_PASSWORD,
      passwordHash: env.SUPER_ADMIN_PASSWORD_HASH,
    });
  }

  // En serverless el seed corre en cada cold start. Si el catálogo ya está
  // completo no hace falta volver a escribir los ejercicios.
  const existing = await queryOne<{ plans: number; exercises: number }>(
    `SELECT
       (SELECT COUNT(*) FROM plans WHERE gym_id = $1) AS plans,
       (SELECT COUNT(*) FROM exercises) AS exercises`,
    [gymId],
  );

  if (
    (existing?.plans ?? 0) >= PLANS.length &&
    (existing?.exercises ?? 0) >= EXERCISES.length
  ) {
    return;
  }

  await transaction(async () => {
    for (const plan of PLANS) {
      await execute(
        `INSERT INTO plans (gym_id, name, days_per_week, price_cents)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (gym_id, days_per_week) DO NOTHING`,
        [gymId, plan.name, plan.daysPerWeek, plan.priceCents],
      );
    }

    for (const exercise of EXERCISES) {
      await execute(
        `INSERT INTO exercises (
          slug, name, pattern, primary_muscles, secondary_muscles, equipment,
          difficulty, impact, contraindications, sport_tags, instructions, alternatives
        ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9::jsonb, $10::jsonb, $11, $12)
        ON CONFLICT (slug) DO UPDATE SET
          name = excluded.name,
          pattern = excluded.pattern,
          primary_muscles = excluded.primary_muscles,
          secondary_muscles = excluded.secondary_muscles,
          equipment = excluded.equipment,
          difficulty = excluded.difficulty,
          impact = excluded.impact,
          contraindications = excluded.contraindications,
          sport_tags = excluded.sport_tags,
          instructions = excluded.instructions,
          alternatives = excluded.alternatives`,
        [
          exercise.slug,
          exercise.name,
          exercise.pattern,
          exercise.primaryMuscles,
          exercise.secondaryMuscles,
          JSON.stringify(exercise.equipment),
          exercise.difficulty,
          exercise.impact,
          JSON.stringify(exercise.contraindications),
          JSON.stringify(exercise.sportTags),
          exercise.instructions,
          exercise.alternatives,
        ],
      );
    }
  });

  const count = await queryOne<{ count: number }>('SELECT COUNT(*) AS count FROM exercises');
  console.log(`Catálogo listo: ${count?.count ?? 0} ejercicios`);
}
