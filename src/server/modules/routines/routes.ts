import { Router } from 'express';
import {
  createMemberRoutine,
  getRoutine,
  getRoutinePdf,
  listExercises,
  patchRoutine,
  previewMemberRoutine,
  regenerate,
} from './controller';

export const memberRoutinesRouter = Router({ mergeParams: true });

memberRoutinesRouter.post('/preview', previewMemberRoutine);
memberRoutinesRouter.post('/', createMemberRoutine);

export const routinesRouter = Router();

routinesRouter.get('/:id/pdf', getRoutinePdf);
routinesRouter.get('/:id', getRoutine);
routinesRouter.patch('/:id', patchRoutine);
routinesRouter.post('/:id/regenerate', regenerate);

export const exercisesRouter = Router();

exercisesRouter.get('/', listExercises);
