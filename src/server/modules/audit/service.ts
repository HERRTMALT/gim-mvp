import type { AuditLogListItem } from '../../../shared/types';
import { getDefaultGymId } from '../../infra/db/tenant';
import { listAuditLogs, type AuditListFilters } from './repository';

export type AuditListQuery = AuditListFilters & { limit: number; offset: number };

export async function getAuditLogs(query: AuditListQuery): Promise<{
  items: AuditLogListItem[];
  total: number;
  limit: number;
  offset: number;
}> {
  const gymId = await getDefaultGymId();
  const { items, total } = await listAuditLogs(gymId, query);
  return { items, total, limit: query.limit, offset: query.offset };
}
