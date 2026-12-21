import type { Request, Response } from 'express';
import { auditQuerySchema, auditScopeSchema } from '../../../shared/schemas';
import { parseQuery } from '../../shared/validation';
import { getAuditActions, getAuditActors, getAuditLogs } from './service';

export async function listAuditLogsHandler(request: Request, response: Response): Promise<void> {
  const query = parseQuery(auditQuerySchema, request.query);
  response.json(await getAuditLogs(query));
}

export async function listAuditActionsHandler(request: Request, response: Response): Promise<void> {
  const query = parseQuery(auditScopeSchema, request.query);
  response.json({ actions: await getAuditActions(query) });
}

export async function listAuditActorsHandler(request: Request, response: Response): Promise<void> {
  const query = parseQuery(auditScopeSchema, request.query);
  response.json({ actors: await getAuditActors(query) });
}
