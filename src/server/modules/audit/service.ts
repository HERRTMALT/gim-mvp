import type { AuditActor, AuditLogListItem } from '../../../shared/types';
import { listAuditActions, listAuditActors, listAuditLogs, type AuditListFilters } from './repository';

export type AuditListQuery = AuditListFilters & { limit: number; offset: number };

// La auditoría es de plataforma (super_admin): recorre todos los gimnasios y
// acepta `gymId` como filtro opcional.
export async function getAuditLogs(query: AuditListQuery): Promise<{
  items: AuditLogListItem[];
  total: number;
  limit: number;
  offset: number;
}> {
  const { items, total } = await listAuditLogs(query);
  return { items, total, limit: query.limit, offset: query.offset };
}

export function getAuditActions(filters: AuditListFilters): Promise<string[]> {
  return listAuditActions(filters);
}

export function getAuditActors(filters: AuditListFilters): Promise<AuditActor[]> {
  return listAuditActors(filters);
}
