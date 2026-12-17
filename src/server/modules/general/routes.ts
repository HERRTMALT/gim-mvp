import { Router } from 'express';
import {
  admins,
  createAdmin,
  createGym,
  createPayment,
  deleteAdmin,
  deleteGym,
  getPaymentInfoHandler,
  gyms,
  payments,
  putPaymentInfoHandler,
  runBilling,
  setGymStatus,
  updateAdmin,
  updateGym,
  updatePayment,
  voidPayment,
} from './controller';

export const generalRouter = Router();

generalRouter.get('/gyms', gyms);
generalRouter.post('/gyms', createGym);
generalRouter.patch('/gyms/:id', updateGym);
generalRouter.patch('/gyms/:id/status', setGymStatus);
generalRouter.delete('/gyms/:id', deleteGym);
generalRouter.get('/gyms/:id/payments', payments);
generalRouter.post('/gyms/:id/payments', createPayment);
generalRouter.patch('/gyms/:id/payments/:paymentId', updatePayment);
generalRouter.post('/gyms/:id/payments/:paymentId/void', voidPayment);
generalRouter.get('/payment-info', getPaymentInfoHandler);
generalRouter.put('/payment-info', putPaymentInfoHandler);
generalRouter.post('/billing/run', runBilling);
generalRouter.get('/admins', admins);
generalRouter.post('/admins', createAdmin);
generalRouter.patch('/admins/:id', updateAdmin);
generalRouter.delete('/admins/:id', deleteAdmin);
