import { Router } from 'express';
import {
  getAppearanceHandler,
  getPortalSettingsHandler,
  listAccountsHandler,
  putAppearanceHandler,
  putPortalSettingsHandler,
  updateAccountHandler,
} from './controller';

export const gymRouter = Router();

gymRouter.get('/portal', getPortalSettingsHandler);
gymRouter.put('/portal', putPortalSettingsHandler);
gymRouter.get('/appearance', getAppearanceHandler);
gymRouter.put('/appearance', putAppearanceHandler);
gymRouter.get('/users', listAccountsHandler);
gymRouter.patch('/users/:id', updateAccountHandler);
