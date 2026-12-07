import { Router } from 'express';
import { admins, createAdmin, gyms } from './controller';

export const generalRouter = Router();

generalRouter.get('/gyms', gyms);
generalRouter.get('/admins', admins);
generalRouter.post('/admins', createAdmin);
