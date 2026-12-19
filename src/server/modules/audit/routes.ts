import { Router } from 'express';
import { listAuditActionsHandler, listAuditLogsHandler } from './controller';

export const auditRouter = Router();

auditRouter.get('/', listAuditLogsHandler);
auditRouter.get('/actions', listAuditActionsHandler);
