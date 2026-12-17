import { Router } from 'express';
import {
  getAppearanceHandler,
  getPaymentInfoHandler,
  getPlatformPaymentInfoForAdminHandler,
  getPortalSettingsHandler,
  getReminderSettingsHandler,
  listAccountsHandler,
  putAppearanceHandler,
  putPaymentInfoHandler,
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
gymRouter.get('/payment-info', getPaymentInfoHandler);
gymRouter.put('/payment-info', putPaymentInfoHandler);
gymRouter.get('/platform-payment-info', getPlatformPaymentInfoForAdminHandler);
gymRouter.get('/users', listAccountsHandler);
gymRouter.patch('/users/:id', updateAccountHandler);
gymRouter.post('/users/:id/reset-password', resetAccountPasswordHandler);
