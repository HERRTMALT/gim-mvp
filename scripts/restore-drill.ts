import 'dotenv/config';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { Client } from 'pg';
import {
  assertEncryptionKey,
  CRITICAL_TABLES,
  decryptBackupBuffer,
  runPsqlRestore,
} from '../src/server/infra/backup';

async function resolveBackupFile(argPath?: string): Promise<string> {
  if (argPath) return path.resolve(argPath);
  const dailyDir = path.resolve(process.env.BACKUP_DIR?.trim() || 'data/backups', 'daily');
  const files = (await readdir(dailyDir))
    .filter((name) => name.endsWith('.sql.gz.enc'))
    .sort()
    .reverse();

  if (files.length === 0) {
    throw new Error(`No hay archivos .sql.gz.enc en ${dailyDir}`);
  }
  return path.join(dailyDir, files[0]);
}

async function countCriticalTables(databaseUrl: string): Promise<Record<string, number>> {
  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    const counts: Record<string, number> = {};
    for (const table of CRITICAL_TABLES) {
      const res = await client.query<{ count: number }>(
        `SELECT count(*)::int AS count FROM public.${table}`,
      );
      counts[table] = res.rows[0]?.count ?? 0;
    }
    return counts;
  } finally {
    await client.end();
  }
}

async function main() {
  const targetAdminUrl = (
    process.env.RESTORE_TARGET_DATABASE_URL ||
    process.env.TEST_DATABASE_URL ||
    ''
  ).trim();
  if (!targetAdminUrl) {
    throw new Error(
      'Falta RESTORE_TARGET_DATABASE_URL o TEST_DATABASE_URL (no se restaura sobre DATABASE_URL por seguridad).',
    );
  }

  const encryptionKey = assertEncryptionKey(process.env.BACKUP_ENCRYPTION_KEY);
  const backupFile = await resolveBackupFile(process.argv[2]);
  const encrypted = await readFile(backupFile);
  const sql = decryptBackupBuffer(encrypted, encryptionKey);

  const tempDbName = `gym_restore_drill_${Date.now()}`;
  const tempUrl = new URL(targetAdminUrl);
  tempUrl.pathname = `/${tempDbName}`;

  const adminClient = new Client({ connectionString: targetAdminUrl });
  await adminClient.connect();

  try {
    await adminClient.query(`CREATE DATABASE "${tempDbName}"`);
    runPsqlRestore(tempUrl.toString(), sql);
    const restoredCounts = await countCriticalTables(tempUrl.toString());

    const sourceUrl = (process.env.BACKUP_DATABASE_URL || process.env.DATABASE_URL || '').trim();
    const sourceCounts = sourceUrl ? await countCriticalTables(sourceUrl) : null;

    const mismatches: string[] = [];
    if (sourceCounts) {
      for (const table of CRITICAL_TABLES) {
        if (restoredCounts[table] !== sourceCounts[table]) {
          mismatches.push(`${table}: origen=${sourceCounts[table]} vs restore=${restoredCounts[table]}`);
        }
      }
    }

    console.log(
      JSON.stringify(
        {
          ok: mismatches.length === 0,
          date: new Date().toISOString().slice(0, 10),
          backupFile: path.relative(process.cwd(), backupFile),
          restoredCounts,
          sourceCounts,
          mismatches,
        },
        null,
        2,
      ),
    );

    if (mismatches.length > 0) {
      process.exitCode = 1;
    }
  } finally {
    await adminClient
      .query(
        `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()`,
        [tempDbName],
      )
      .catch(() => {});
    await adminClient.query(`DROP DATABASE IF EXISTS "${tempDbName}"`).catch(() => {});
    await adminClient.end();
  }
}

main().catch((error) => {
  console.error(`Restore drill fallido: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
