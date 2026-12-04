import { AsyncLocalStorage } from 'node:async_hooks';
import pg from 'pg';
import { env } from '../../config/env';

/**
 * Acceso a PostgreSQL (Supabase en producción, Postgres local en desarrollo).
 *
 * Toda la app usa SQL parametrizado y helpers async. Las transacciones se
 * propagan con `AsyncLocalStorage`: cualquier `queryAll`/`queryOne`/`execute`
 * llamado dentro de `transaction()` reutiliza el mismo cliente y participa de
 * la misma transacción.
 */

const { Pool, types } = pg;

// `bigint` (int8) se usa para IDs y contadores: lo queremos como number.
types.setTypeParser(20, (value) => Number(value));
// Las fechas de negocio (`date`) se devuelven como string YYYY-MM-DD, sin
// conversión a `Date` ni corrimientos de zona horaria.
types.setTypeParser(1082, (value) => value);

function resolveSsl(): false | { rejectUnauthorized: boolean } {
  if (env.DATABASE_SSL === 'false') return false;
  if (env.DATABASE_SSL === 'true') return { rejectUnauthorized: false };

  try {
    const url = new URL(env.DATABASE_URL);
    if (['localhost', '127.0.0.1', '::1'].includes(url.hostname)) return false;
    if (url.searchParams.get('sslmode') === 'disable') return false;
  } catch {
    // Si la URL no se puede parsear, dejamos que `pg` falle con su propio error.
  }

  // Supabase usa certificados que node-postgres no valida por defecto.
  return { rejectUnauthorized: false };
}

export const pool = new Pool({
  connectionString: env.DATABASE_URL,
  ssl: resolveSsl(),
  max: env.NODE_ENV === 'production' ? 2 : 10,
  idleTimeoutMillis: 10_000,
  connectionTimeoutMillis: 10_000,
});

pool.on('error', (error) => {
  // Nunca logueamos la cadena de conexión ni datos de consultas.
  console.error('Error en el pool de PostgreSQL:', error.message);
});

export type SqlValue =
  | string
  | number
  | boolean
  | bigint
  | Date
  | null
  | undefined
  | object;

const transactionStorage = new AsyncLocalStorage<pg.PoolClient>();

async function withClient<T>(fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const active = transactionStorage.getStore();
  if (active) return fn(active);

  const client = await pool.connect();
  try {
    return await fn(client);
  } finally {
    client.release();
  }
}

export async function queryAll<T extends pg.QueryResultRow = pg.QueryResultRow>(
  sql: string,
  params: SqlValue[] = [],
): Promise<T[]> {
  return withClient(async (client) => {
    const result = await client.query<T>(sql, params);
    return result.rows;
  });
}

export async function queryOne<T extends pg.QueryResultRow = pg.QueryResultRow>(
  sql: string,
  params: SqlValue[] = [],
): Promise<T | undefined> {
  const rows = await queryAll<T>(sql, params);
  return rows[0];
}

/** Ejecuta una sentencia y devuelve la cantidad de filas afectadas. */
export async function execute(sql: string, params: SqlValue[] = []): Promise<number> {
  return withClient(async (client) => {
    const result = await client.query(sql, params);
    return result.rowCount ?? 0;
  });
}

/** Ejecuta SQL con múltiples sentencias (sin parámetros). Para migraciones. */
export async function exec(sql: string): Promise<void> {
  await withClient(async (client) => {
    await client.query(sql);
  });
}

export async function transaction<T>(fn: () => Promise<T>): Promise<T> {
  if (transactionStorage.getStore()) return fn();

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await transactionStorage.run(client, fn);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // Si el rollback falla, conservamos el error original.
    }
    throw error;
  } finally {
    client.release();
  }
}

export async function closeDb(): Promise<void> {
  await pool.end();
}
