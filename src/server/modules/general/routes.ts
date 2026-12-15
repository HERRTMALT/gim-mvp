import { Router } from 'express';
import {
  admins,
  createAdmin,
  createGym,
  createPayment,
  deleteAdmin,
  deleteGym,
  gyms,
  payments,
  setGymStatus,
  updateAdmin,
  updateGym,
} from './controller';

export const generalRouter = Router();

generalRouter.get('/gyms', gyms);
generalRouter.post('/gyms', createGym);
generalRouter.patch('/gyms/:id', updateGym);
generalRouter.patch('/gyms/:id/status', setGymStatus);
generalRouter.delete('/gyms/:id', deleteGym);
generalRouter.get('/gyms/:id/payments', payments);
generalRouter.post('/gyms/:id/payments', createPayment);
generalRouter.get('/admins', admins);
generalRouter.post('/admins', createAdmin);
generalRouter.patch('/admins/:id', updateAdmin);
generalRouter.delete('/admins/:id', deleteAdmin);
