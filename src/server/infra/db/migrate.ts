import { exec, execute, queryAll, transaction } from './index';
import { MIGRATIONS } from './migrations.generated';

type AppliedMigration = { version: string };

/**
 * Aplica las migraciones embebidas de PostgreSQL.
 *
 * Las migraciones son idempotentes, así que también se pueden correr sobre una
 * base que ya fue inicializada con la CLI de Supabase.
 */
export async function runMigrations(): Promise<void> {
  await exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);

  const applied = new Set(
    (await queryAll<AppliedMigration>('SELECT version FROM schema_migrations')).map(
      (row) => row.version,
    ),
  );

  for (const migration of MIGRATIONS) {
    if (applied.has(migration.version)) continue;

    await transaction(async () => {
      await exec(migration.sql);
      await execute(
        `INSERT INTO schema_migrations (version) VALUES ($1)
         ON CONFLICT (version) DO NOTHING`,
        [migration.version],
      );
    });

    console.log(`Migración aplicada: ${migration.version}`);
  }
}
