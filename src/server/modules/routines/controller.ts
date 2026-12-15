import type { NextFunction, Request, Response } from 'express';
import { routineInputSchema, routineSaveSchema, routineUpdateSchema } from '../../../shared/schemas';
import { parseBody, parseId } from '../../shared/validation';
import { renderRoutinePdf } from '../../infra/pdf/render';
import { ForbiddenError } from '../../shared/errors';
import { queryOne } from '../../infra/db';
import { getDefaultGymId } from '../../infra/db/tenant';
import {
  editRoutine,
  getRoutineOrThrow,
  getRoutinePdfData,
  handleRoutineError,
  listExerciseCatalog,
  previewRoutine,
  regenerateRoutine,
  saveRoutine,
} from './service';

async function assertPremiumGym(): Promise<void> {
  const gymId = await getDefaultGymId();
  const gym = await queryOne<{ plan: string }>('SELECT plan FROM gyms WHERE id = $1', [gymId]);
  if (gym?.plan !== 'premium') {
    throw new ForbiddenError('La generación automática de rutinas está disponible en el plan Premium.');
  }
}

export async function previewMemberRoutine(request: Request, response: Response): Promise<void> {
  const memberId = parseId((request.params as { memberId?: string }).memberId, 'socio');
  const input = parseBody(routineInputSchema, request.body);
  try {
    await assertPremiumGym();
    response.json(await previewRoutine(memberId, input));
  } catch (error) {
    handleRoutineError(error);
  }
}

export async function createMemberRoutine(request: Request, response: Response): Promise<void> {
  const memberId = parseId((request.params as { memberId?: string }).memberId, 'socio');
  const { input, plan } = parseBody(routineSaveSchema, request.body);
  try {
    if (!plan) await assertPremiumGym();
    const routine = await saveRoutine(memberId, input, plan);
    response.status(201).json({ routine });
  } catch (error) {
    handleRoutineError(error);
  }
}

export async function getRoutine(request: Request, response: Response): Promise<void> {
  const id = parseId(request.params.id);
  response.json({ routine: await getRoutineOrThrow(id) });
}

export async function patchRoutine(request: Request, response: Response): Promise<void> {
  const id = parseId(request.params.id);
  const { plan } = parseBody(routineUpdateSchema, request.body);
  response.json({ routine: await editRoutine(id, plan) });
}

export async function regenerate(request: Request, response: Response): Promise<void> {
  const id = parseId(request.params.id);
  try {
    await assertPremiumGym();
    response.status(201).json({ routine: await regenerateRoutine(id) });
  } catch (error) {
    handleRoutineError(error);
  }
}

export async function getRoutinePdf(
  request: Request,
  response: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const id = parseId(request.params.id);
    const { routine, member, gymName } = await getRoutinePdfData(id);
    const buffer = await renderRoutinePdf(routine, member, gymName);
    const safeName = `${member.lastName}-${member.firstName}`
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9-_]+/g, '-')
      .replace(/^-+|-+$/g, '');
    response.setHeader('Content-Type', 'application/pdf');
    response.setHeader(
      'Content-Disposition',
      `attachment; filename="rutina-${safeName}-v${routine.version}.pdf"`,
    );
    response.send(buffer);
  } catch (error) {
    next(error);
  }
}

export async function listExercises(_request: Request, response: Response): Promise<void> {
  response.json({ exercises: await listExerciseCatalog() });
}
