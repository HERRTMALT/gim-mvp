import { Router } from 'express';
import { listAuditActionsHandler, listAuditActorsHandler, listAuditLogsHandler } from './controller';

export const auditRouter = Router();

auditRouter.get('/', listAuditLogsHandler);
auditRouter.get('/actions', listAuditActionsHandler);
auditRouter.get('/actors', listAuditActorsHandler);
