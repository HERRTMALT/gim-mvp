import type { RoutineInput, RoutinePlan } from '../../../shared/types';
import { generateRoutine, RoutineSafetyError } from '../../domain/routines/engine';
import { env } from '../../config/env';
import { AppError, NotFoundError } from '../../shared/errors';
import { getDefaultGymId } from '../../infra/db/tenant';
import { getMemberDetails, getMemberRow } from '../members/repository';
import { getGymNameById } from '../gym/repository';
import {
  createRoutine,
  getRoutine,
  getRoutineRow,
  listExercises,
} from './repository';

async function ensureMember(memberId: number): Promise<void> {
  if (!(await getMemberRow(memberId))) throw new NotFoundError('Socio no encontrado');
}

export async function previewRoutine(memberId: number, input: RoutineInput) {
  await ensureMember(memberId);
  return generateRoutine(input, await listExercises(), input.seed);
}

export async function saveRoutine(
  memberId: number,
  input: RoutineInput,
  providedPlan?: RoutinePlan,
) {
  await ensureMember(memberId);
  if (providedPlan) {
    const id = await createRoutine({
      memberId,
      input,
      plan: providedPlan,
      warnings: ['Rutina creada manualmente. Revisá la coherencia antes de entregarla.'],
      source: 'manual',
      rulesVersion: 'manual-1',
      seed: 0,
    });
    return getRoutine(id);
  }

  const generated = generateRoutine(input, await listExercises(), input.seed);
  const id = await createRoutine({
    memberId,
    input,
    plan: generated.plan,
    warnings: generated.warnings,
    source: 'auto',
    rulesVersion: generated.rulesVersion,
    seed: generated.seed,
  });
  return getRoutine(id);
}

export async function editRoutine(routineId: number, plan: RoutinePlan) {
  const existing = await getRoutineRow(routineId);
  if (!existing) throw new NotFoundError('Rutina no encontrada');

  const routine = await getRoutine(routineId);
  if (!routine) throw new NotFoundError('Rutina no encontrada');

  const id = await createRoutine({
    memberId: routine.memberId,
    input: routine.input,
    plan,
    warnings: [...routine.warnings, 'Rutina editada manualmente. Revisá la coherencia antes de entregarla.'],
    source: 'manual',
    rulesVersion: routine.rulesVersion,
    seed: 0,
  });

  return getRoutine(id);
}

export async function regenerateRoutine(routineId: number) {
  const existing = await getRoutineRow(routineId);
  if (!existing) throw new NotFoundError('Rutina no encontrada');

  const routine = await getRoutine(routineId);
  if (!routine) throw new NotFoundError('Rutina no encontrada');

  const nextSeed = (routine.input.seed ?? 0) + 1;
  const input: RoutineInput = { ...routine.input, seed: nextSeed };
  const generated = generateRoutine(input, await listExercises(), nextSeed);

  const id = await createRoutine({
    memberId: routine.memberId,
    input,
    plan: generated.plan,
    warnings: generated.warnings,
    source: 'auto',
    rulesVersion: generated.rulesVersion,
    seed: generated.seed,
  });

  return getRoutine(id);
}

export async function getRoutineOrThrow(id: number) {
  const routine = await getRoutine(id);
  if (!routine) throw new NotFoundError('Rutina no encontrada');
  return routine;
}

export async function getRoutinePdfData(id: number) {
  const routine = await getRoutineOrThrow(id);
  const member = await getMemberDetails(routine.memberId);
  if (!member) throw new NotFoundError('Socio no encontrado');
  const gymName = (await getGymNameById(await getDefaultGymId())) ?? env.GYM_NAME;
  return { routine, member, gymName };
}

export function listExerciseCatalog() {
  return listExercises();
}

export function handleRoutineError(error: unknown): never {
  if (error instanceof RoutineSafetyError) {
    throw new AppError(422, 'ROUTINE_SAFETY', error.message);
  }
  throw error;
}
