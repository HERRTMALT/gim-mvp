import { Router } from 'express';
import { getDashboard } from './repository';

export const dashboardRouter = Router();

dashboardRouter.get('/', async (_request, response) => {
  response.json(await getDashboard());
});
