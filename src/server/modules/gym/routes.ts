import { Router } from 'express';
import {
  getPortalSettingsHandler,
  listAccountsHandler,
  putPortalSettingsHandler,
  updateAccountHandler,
} from './controller';

export const gymRouter = Router();

gymRouter.get('/portal', getPortalSettingsHandler);
gymRouter.put('/portal', putPortalSettingsHandler);
gymRouter.get('/users', listAccountsHandler);
gymRouter.patch('/users/:id', updateAccountHandler);
