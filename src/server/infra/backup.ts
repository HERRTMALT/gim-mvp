import { spawnSync } from 'node:child_process';
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import { readdir, unlink } from 'node:fs/promises';
import path from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';

const MAGIC = Buffer.from('GYMBK1', 'ascii');
const SALT_BYTES = 16;
const IV_BYTES = 12;
const TAG_BYTES = 16;
const MIN_KEY_LENGTH = 16;
const POSTGRES_DOCKER_IMAGE = 'postgres:17-alpine';

export const CRITICAL_TABLES = [
  'gyms',
  'users',
  'members',
  'member_health',
  'plans',
  'memberships',
  'routines',
  'workout_logs',
  'events',
  'event_inscriptions',
  'audit_logs',
] as const;

export function assertEncryptionKey(key: string | undefined): string {
  const trimmed = key?.trim() ?? '';
  if (trimmed.length < MIN_KEY_LENGTH) {
    throw new Error(
      `BACKUP_ENCRYPTION_KEY es obligatoria y debe tener al menos ${MIN_KEY_LENGTH} caracteres.`,
    );
  }
  return trimmed;
}

export function encryptBackupBuffer(plainSql: Buffer, passphrase: string): Buffer {
  const keyText = assertEncryptionKey(passphrase);
  const compressed = gzipSync(plainSql, { level: 9 });
  const salt = randomBytes(SALT_BYTES);
  const iv = randomBytes(IV_BYTES);
  const key = scryptSync(keyText, salt, 32);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(compressed), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([MAGIC, salt, iv, tag, encrypted]);
}

export function decryptBackupBuffer(payload: Buffer, passphrase: string): Buffer {
  const keyText = assertEncryptionKey(passphrase);
  const headerSize = MAGIC.length + SALT_BYTES + IV_BYTES + TAG_BYTES;
  if (payload.length <= headerSize || !payload.subarray(0, MAGIC.length).equals(MAGIC)) {
    throw new Error('El archivo de backup no tiene un formato válido o está corrupto.');
  }

  let offset = MAGIC.length;
  const salt = payload.subarray(offset, offset + SALT_BYTES);
  offset += SALT_BYTES;
  const iv = payload.subarray(offset, offset + IV_BYTES);
  offset += IV_BYTES;
  const tag = payload.subarray(offset, offset + TAG_BYTES);
  offset += TAG_BYTES;
  const ciphertext = payload.subarray(offset);

  const key = scryptSync(keyText, salt, 32);
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  const compressed = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return gunzipSync(compressed);
}

export function buildBackupNames(date = new Date()) {
  const iso = date.toISOString().slice(0, 10);
  return {
    dailyName: `gym-${iso}.sql.gz.enc`,
    monthlyName: `gym-${iso.slice(0, 7)}.sql.gz.enc`,
    isFirstOfMonth: iso.endsWith('-01'),
  };
}

export async function pruneBackups(dir: string, keep: number): Promise<string[]> {
  const entries = await readdir(dir);
  const backups = entries
    .filter((name) => name.endsWith('.sql.gz.enc'))
    .sort()
    .reverse();

  const toDelete = backups.slice(keep);
  await Promise.all(toDelete.map((name) => unlink(path.join(dir, name))));
  return toDelete;
}

function runPostgresTool(
  tool: 'pg_dump' | 'psql',
  args: string[],
  databaseUrl: string,
  input?: Buffer,
): Buffer {
  const native = spawnSync(tool, [...args, databaseUrl], {
    input,
    maxBuffer: 128 * 1024 * 1024,
  });

  if (!native.error) {
    if (native.status !== 0) {
      throw new Error(`${tool} falló (${native.status}): ${native.stderr.toString('utf8').trim()}`);
    }
    return native.stdout;
  }

  if ((native.error as NodeJS.ErrnoException).code !== 'ENOENT') {
    throw native.error;
  }

  // En entornos sin cliente PostgreSQL local se usa la imagen oficial vía Docker.
  const escapedArgs = args.join(' ');
  const docker = spawnSync(
    'docker',
    [
      'run',
      '--rm',
      ...(input ? ['-i'] : []),
      '--network',
      'host',
      '-e',
      `PG_TARGET_URL=${databaseUrl}`,
      POSTGRES_DOCKER_IMAGE,
      'sh',
      '-c',
      `${tool} ${escapedArgs} "$PG_TARGET_URL"`,
    ],
    {
      input,
      maxBuffer: 128 * 1024 * 1024,
    },
  );

  if (docker.error) throw docker.error;
  if (docker.status !== 0) {
    throw new Error(`${tool} (docker) falló (${docker.status}): ${docker.stderr.toString('utf8').trim()}`);
  }
  return docker.stdout;
}

export function runPgDump(databaseUrl: string): Buffer {
  return runPostgresTool(
    'pg_dump',
    ['--schema=public', '--no-owner', '--no-privileges', '--clean', '--if-exists'],
    databaseUrl,
  );
}

export function runPsqlRestore(databaseUrl: string, sql: Buffer): void {
  runPostgresTool('psql', ['-v', 'ON_ERROR_STOP=1'], databaseUrl, sql);
}

export async function notifyBackupFailure(reason: string): Promise<void> {
  const webhookUrl = process.env.BACKUP_ALERT_WEBHOOK_URL?.trim();
  if (webhookUrl) {
    try {
      await fetch(webhookUrl, {
        method: 'POST',
        signal: AbortSignal.timeout(8_000),
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          service: 'gimnasio-mvp',
          event: 'backup.failed',
          message: reason,
          timestamp: new Date().toISOString(),
        }),
      });
    } catch (error) {
      console.error('No pudimos enviar alerta al webhook de backup:', error);
    }
  }

  const apiKey = process.env.BREVO_API_KEY?.trim();
  const from = process.env.EMAIL_FROM?.trim();
  const to = (process.env.BACKUP_ALERT_EMAIL || process.env.OWNER_EMAIL || '').trim();
  if (apiKey && from && to) {
    try {
      await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        signal: AbortSignal.timeout(8_000),
        headers: {
          'api-key': apiKey,
          'content-type': 'application/json',
          accept: 'application/json',
        },
        body: JSON.stringify({
          sender: { email: from, name: process.env.EMAIL_FROM_NAME || process.env.GYM_NAME || 'Gimnasio' },
          to: [{ email: to }],
          subject: '[ALERTA] Falló el backup de PostgreSQL',
          textContent: `El backup diario falló (${new Date().toISOString()}).\n\nMotivo: ${reason}`,
          tags: ['backup-alert'],
        }),
      });
    } catch (error) {
      console.error('No pudimos enviar alerta de backup por Brevo:', error);
    }
  }
}
