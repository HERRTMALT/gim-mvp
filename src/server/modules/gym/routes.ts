import { Router } from 'express';
import {
  getAppearanceHandler,
  getPortalSettingsHandler,
  getReminderSettingsHandler,
  listAccountsHandler,
  putAppearanceHandler,
  putPortalSettingsHandler,
  putReminderSettingsHandler,
  resetAccountPasswordHandler,
  updateAccountHandler,
} from './controller';

export const gymRouter = Router();

gymRouter.get('/portal', getPortalSettingsHandler);
gymRouter.put('/portal', putPortalSettingsHandler);
gymRouter.get('/appearance', getAppearanceHandler);
gymRouter.put('/appearance', putAppearanceHandler);
gymRouter.get('/reminders', getReminderSettingsHandler);
gymRouter.put('/reminders', putReminderSettingsHandler);
gymRouter.get('/users', listAccountsHandler);
gymRouter.patch('/users/:id', updateAccountHandler);
gymRouter.post('/users/:id/reset-password', resetAccountPasswordHandler);
