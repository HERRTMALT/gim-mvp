import { Router } from 'express';
import { exportEntity, importMembersHandler } from './controller';

export const dataRouter = Router();

dataRouter.get('/export/:entity', exportEntity);
dataRouter.post('/import/members', importMembersHandler);
