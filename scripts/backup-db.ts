import 'dotenv/config';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  assertEncryptionKey,
  buildBackupNames,
  encryptBackupBuffer,
  notifyBackupFailure,
  pruneBackups,
  runPgDump,
} from '../src/server/infra/backup';

const DAILY_RETENTION = 30;
const MONTHLY_RETENTION = 12;

async function main() {
  const databaseUrl = (process.env.BACKUP_DATABASE_URL || process.env.DATABASE_URL || '').trim();
  if (!databaseUrl) {
    throw new Error('Falta DATABASE_URL (o BACKUP_DATABASE_URL) para generar el backup.');
  }

  const encryptionKey = assertEncryptionKey(process.env.BACKUP_ENCRYPTION_KEY);
  const backupRoot = path.resolve(process.env.BACKUP_DIR?.trim() || 'data/backups');
  const dailyDir = path.join(backupRoot, 'daily');
  const monthlyDir = path.join(backupRoot, 'monthly');

  await mkdir(dailyDir, { recursive: true, mode: 0o700 });
  await mkdir(monthlyDir, { recursive: true, mode: 0o700 });

  const { dailyName, monthlyName, isFirstOfMonth } = buildBackupNames();
  const dailyPath = path.join(dailyDir, dailyName);
  const monthlyPath = path.join(monthlyDir, monthlyName);

  const sql = runPgDump(databaseUrl);
  const encrypted = encryptBackupBuffer(sql, encryptionKey);
  await writeFile(dailyPath, encrypted, { mode: 0o600 });

  let savedMonthly = false;
  if (isFirstOfMonth || !existsSync(monthlyPath)) {
    await copyFile(dailyPath, monthlyPath);
    savedMonthly = true;
  }

  const prunedDaily = await pruneBackups(dailyDir, DAILY_RETENTION);
  const prunedMonthly = await pruneBackups(monthlyDir, MONTHLY_RETENTION);

  console.log(
    JSON.stringify({
      ok: true,
      dailyPath: path.relative(process.cwd(), dailyPath),
      monthlyPath: savedMonthly ? path.relative(process.cwd(), monthlyPath) : null,
      bytes: encrypted.length,
      prunedDaily: prunedDaily.length,
      prunedMonthly: prunedMonthly.length,
    }),
  );
}

main().catch(async (error) => {
  const reason = error instanceof Error ? error.message : String(error);
  console.error(`Backup fallido: ${reason}`);
  await notifyBackupFailure(reason);
  process.exit(1);
});
