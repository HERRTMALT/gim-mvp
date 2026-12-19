import type { Request, Response } from 'express';
import { auditQuerySchema } from '../../../shared/schemas';
import { parseQuery } from '../../shared/validation';
import { getDefaultGymId } from '../../infra/db/tenant';
import { listAuditActions } from './repository';
import { getAuditLogs } from './service';

export async function listAuditLogsHandler(request: Request, response: Response): Promise<void> {
  const query = parseQuery(auditQuerySchema, request.query);
  response.json(await getAuditLogs(query));
}

export async function listAuditActionsHandler(_request: Request, response: Response): Promise<void> {
  const gymId = await getDefaultGymId();
  response.json({ actions: await listAuditActions(gymId) });
}
