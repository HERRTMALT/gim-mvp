import { Router } from 'express';
import { runReminders } from './controller';

export const cronRouter = Router();

cronRouter.get('/reminders', runReminders);
