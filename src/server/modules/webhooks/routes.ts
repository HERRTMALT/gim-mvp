import { Router } from 'express';
import { receiveBrevoEvent } from './controller';

export const webhooksRouter = Router();

webhooksRouter.post('/brevo', receiveBrevoEvent);
