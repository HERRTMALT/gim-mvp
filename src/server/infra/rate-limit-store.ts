import type { ClientRateLimitInfo, IncrementResponse, Options, Store } from 'express-rate-limit';
import { execute, queryOne } from './db/index';

type CounterRow = { total_hits: number; reset_at: Date };

/**
 * Contador de rate limit en PostgreSQL.
 *
 * El MemoryStore de express-rate-limit vive por proceso: en serverless cada
 * instancia tiene su propio contador y la fuerza bruta distribuida queda
 * abierta. Este store comparte el estado entre todas las instancias.
 *
 * shortcut: las filas vencidas quedan en la tabla hasta que se reutiliza la
 * clave; agregar limpieza periódica si la tabla crece demasiado.
 */
export class PostgresRateLimitStore implements Store {
  readonly prefix: string;
  private windowMs = 0;

  constructor(prefix: string) {
    this.prefix = `rl:${prefix}:`;
  }

  init(options: Pick<Options, 'windowMs'>): void {
    this.windowMs = options.windowMs;
  }

  private key(key: string): string {
    return `${this.prefix}${key}`;
  }

  async get(key: string): Promise<ClientRateLimitInfo | undefined> {
    const row = await queryOne<CounterRow>(
      `SELECT total_hits, reset_at FROM rate_limit_counters
       WHERE key = $1 AND reset_at > now()`,
      [this.key(key)],
    );
    return row ? { totalHits: row.total_hits, resetTime: row.reset_at } : undefined;
  }

  async increment(key: string): Promise<IncrementResponse> {
    const resetAt = new Date(Date.now() + this.windowMs);
    const row = await queryOne<CounterRow>(
      `INSERT INTO rate_limit_counters (key, total_hits, reset_at)
       VALUES ($1, 1, $2)
       ON CONFLICT (key) DO UPDATE SET
         total_hits = CASE
           WHEN rate_limit_counters.reset_at <= now() THEN 1
           ELSE rate_limit_counters.total_hits + 1
         END,
         reset_at = CASE
           WHEN rate_limit_counters.reset_at <= now() THEN $2
           ELSE rate_limit_counters.reset_at
         END
       RETURNING total_hits, reset_at`,
      [this.key(key), resetAt],
    );
    return { totalHits: row!.total_hits, resetTime: row!.reset_at };
  }

  async decrement(key: string): Promise<void> {
    await execute(
      `UPDATE rate_limit_counters SET total_hits = greatest(total_hits - 1, 0)
       WHERE key = $1`,
      [this.key(key)],
    );
  }

  async resetKey(key: string): Promise<void> {
    await execute('DELETE FROM rate_limit_counters WHERE key = $1', [this.key(key)]);
  }

  async resetAll(): Promise<void> {
    await execute('DELETE FROM rate_limit_counters WHERE key LIKE $1', [`${this.prefix}%`]);
  }
}
