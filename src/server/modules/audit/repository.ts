import type { AuditActor, AuditLogListItem } from '../../../shared/types';
import type { SqlValue } from '../../infra/db';
import { execute, queryAll, queryOne } from '../../infra/db';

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

type AuditRow = {
  id: number;
  actor_id: number | null;
  actor_email: string | null;
  gym_id: number | null;
  gym_name: string | null;
  action: string;
  entity_type: string;
  entity_id: number | null;
  metadata: unknown;
  created_at: string | Date;
};

export type AuditListFilters = {
  action?: string;
  actorId?: number;
  gymId?: number;
  from?: string;
  to?: string;
};

function mapRow(row: AuditRow): AuditLogListItem {
  let metadata: Record<string, unknown> = {};
  if (row.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata)) {
    metadata = row.metadata as Record<string, unknown>;
  }
  return {
    id: row.id,
    actorId: row.actor_id,
    actorEmail: row.actor_email,
    gymId: row.gym_id,
    gymName: row.gym_name,
    action: row.action,
    entityType: row.entity_type,
    entityId: row.entity_id,
    metadata,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : new Date(row.created_at).toISOString(),
  };
}

// La vista es de plataforma: sin gymId recorre todos los gimnasios y los
// eventos sin gimnasio (por ejemplo, cambios de datos de cobro).
function buildWhere(filters: AuditListFilters): { clause: string; params: SqlValue[] } {
  const conditions: string[] = [];
  const params: SqlValue[] = [];

  if (filters.gymId) {
    params.push(filters.gymId);
    conditions.push(`a.gym_id = $${params.length}`);
  }
  if (filters.action) {
    params.push(filters.action);
    conditions.push(`a.action = $${params.length}`);
  }
  if (filters.actorId) {
    params.push(filters.actorId);
    conditions.push(`a.actor_id = $${params.length}`);
  }
  if (filters.from) {
    params.push(filters.from);
    conditions.push(`a.created_at >= $${params.length}::date`);
  }
  if (filters.to) {
    params.push(filters.to);
    conditions.push(`a.created_at < ($${params.length}::date + interval '1 day')`);
  }

  return { clause: conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '', params };
}

export async function listAuditLogs(
  filters: AuditListFilters & { limit: number; offset: number },
): Promise<{ items: AuditLogListItem[]; total: number }> {
  const { clause, params } = buildWhere(filters);

  const totalRow = await queryOne<{ total: number }>(
    `SELECT COUNT(*)::int AS total
     FROM audit_logs a
     ${clause}`,
    params,
  );

  const rows = await queryAll<AuditRow>(
    `SELECT a.id, a.actor_id, u.email AS actor_email, a.gym_id, g.name AS gym_name,
            a.action, a.entity_type, a.entity_id, a.metadata, a.created_at
     FROM audit_logs a
     LEFT JOIN users u ON u.id = a.actor_id
     LEFT JOIN gyms g ON g.id = a.gym_id
     ${clause}
     ORDER BY a.created_at DESC, a.id DESC
     LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, filters.limit, filters.offset],
  );

  return { items: rows.map(mapRow), total: totalRow?.total ?? 0 };
}

export async function listAuditActions(filters: AuditListFilters): Promise<string[]> {
  const { clause, params } = buildWhere(filters);
  const rows = await queryAll<{ action: string }>(
    `SELECT DISTINCT a.action FROM audit_logs a ${clause} ORDER BY a.action`,
    params,
  );
  return rows.map((row) => row.action);
}

export async function listAuditActors(filters: AuditListFilters): Promise<AuditActor[]> {
  const { clause, params } = buildWhere(filters);
  return queryAll<AuditActor>(
    `SELECT DISTINCT u.id, u.email
     FROM audit_logs a
     JOIN users u ON u.id = a.actor_id
     ${clause}
     ORDER BY u.email`,
    params,
  );
}
