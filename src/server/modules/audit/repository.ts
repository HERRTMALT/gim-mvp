import type { SqlValue } from '../../infra/db';
import { execute } from '../../infra/db';

export type AuditEvent = {
  actorId: number | null;
  gymId: number | null;
  action: string;
  entityType?: string;
  entityId?: number | null;
  metadata?: Record<string, SqlValue>;
};

/**
 * Auditoría administrativa. Nunca incluir contraseñas, tokens ni datos de salud.
 */
export function recordAudit(event: AuditEvent): Promise<number> {
  return execute(
    `INSERT INTO audit_logs (actor_id, gym_id, action, entity_type, entity_id, metadata)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
    [
      event.actorId,
      event.gymId,
      event.action,
      event.entityType ?? '',
      event.entityId ?? null,
      JSON.stringify(event.metadata ?? {}),
    ],
  );
}
