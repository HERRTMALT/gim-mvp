// Bloqueo progresivo de intentos de login fallidos.
//
// A partir del tercer fallo se exige una espera que se duplica en cada fallo
// siguiente (30 s, 60 s, 120 s, …), con un tope máximo. El estado es por
// cliente (IP) y se guarda en memoria, igual que el rate limit de Express.

type AttemptRecord = {
  failures: number;
  blockedUntil: number;
  lastFailureAt: number;
};

type LoginThrottleOptions = {
  freeAttempts?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  resetAfterMs?: number;
};

const DEFAULTS = {
  freeAttempts: 3,
  baseDelayMs: 30_000,
  maxDelayMs: 15 * 60_000,
  resetAfterMs: 60 * 60_000,
};

export class LoginThrottle {
  private readonly attempts = new Map<string, AttemptRecord>();
  private readonly freeAttempts: number;
  private readonly baseDelayMs: number;
  private readonly maxDelayMs: number;
  private readonly resetAfterMs: number;

  constructor(options: LoginThrottleOptions = {}) {
    this.freeAttempts = options.freeAttempts ?? DEFAULTS.freeAttempts;
    this.baseDelayMs = options.baseDelayMs ?? DEFAULTS.baseDelayMs;
    this.maxDelayMs = options.maxDelayMs ?? DEFAULTS.maxDelayMs;
    this.resetAfterMs = options.resetAfterMs ?? DEFAULTS.resetAfterMs;
  }

  /** Milisegundos que faltan para poder volver a intentar (0 si no está bloqueado). */
  waitMs(key: string, now = Date.now()): number {
    this.prune(now);
    const record = this.attempts.get(key);
    if (!record || record.blockedUntil <= now) return 0;
    return record.blockedUntil - now;
  }

  /**
   * Registra un fallo y devuelve la espera exigida. En los primeros fallos es
   * 0; a partir del tercero crece duplicándose en cada intento.
   */
  registerFailure(key: string, now = Date.now()): number {
    this.prune(now);
    let record = this.attempts.get(key);
    if (!record || now - record.lastFailureAt > this.resetAfterMs) {
      record = { failures: 0, blockedUntil: 0, lastFailureAt: now };
    }

    record.failures += 1;
    record.lastFailureAt = now;

    const excess = record.failures - this.freeAttempts;
    if (excess >= 0) {
      const delay = Math.min(this.baseDelayMs * 2 ** excess, this.maxDelayMs);
      record.blockedUntil = now + delay;
    }

    this.attempts.set(key, record);
    return Math.max(0, record.blockedUntil - now);
  }

  /** Intentos libres que le quedan al cliente antes de la primera espera. */
  attemptsRemaining(key: string, now = Date.now()): number {
    const record = this.attempts.get(key);
    if (!record || now - record.lastFailureAt > this.resetAfterMs) return this.freeAttempts;
    return Math.max(0, this.freeAttempts - record.failures);
  }

  clear(key: string): void {
    this.attempts.delete(key);
  }

  private prune(now: number): void {
    for (const [key, record] of this.attempts) {
      if (record.blockedUntil <= now && now - record.lastFailureAt > this.resetAfterMs) {
        this.attempts.delete(key);
      }
    }
  }
}
