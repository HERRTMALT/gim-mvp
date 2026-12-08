import { Router } from 'express';
import {
  cancelInscription,
  createEvent,
  createInscription,
  getEvent,
  getMyEventHandler,
  inscriptions,
  listEvents,
  listMyEventsHandler,
  setStatus,
  updateEvent,
} from './controller';

// Admin del gimnasio: ABM y listado de inscriptos.
export const adminEventsRouter = Router();

adminEventsRouter.get('/', listEvents);
adminEventsRouter.post('/', createEvent);
adminEventsRouter.get('/:id', getEvent);
adminEventsRouter.put('/:id', updateEvent);
adminEventsRouter.patch('/:id/status', setStatus);
adminEventsRouter.get('/:id/inscriptions', inscriptions);

// Socio: eventos publicados, inscripción y cancelación.
export const memberEventsRouter = Router();

memberEventsRouter.get('/', listMyEventsHandler);
memberEventsRouter.get('/:id', getMyEventHandler);
memberEventsRouter.post('/:id/inscriptions', createInscription);
memberEventsRouter.delete('/:id/inscriptions', cancelInscription);
