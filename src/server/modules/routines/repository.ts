import type { RoutineInput, RoutinePlan } from '../../../shared/types';
import type { ExerciseSeed } from '../../domain/routines/exercises';
import { queryAll, queryOne, transaction } from '../../infra/db';
import { getDefaultGymId } from '../../infra/db/tenant';
import {
  mapRoutine,
  parseJsonArray,
  type RoutineRow,
} from '../../shared/mappers';

type ExerciseRow = {
  id: number;
  slug: string;
  name: string;
  pattern: string;
  primary_muscles: string;
  secondary_muscles: string;
  equipment: unknown;
  difficulty: number;
  impact: string;
  contraindications: unknown;
  sport_tags: unknown;
  instructions: string;
  alternatives: string;
};

export async function listExercises(): Promise<ExerciseSeed[]> {
  const rows = await queryAll<ExerciseRow>(
    'SELECT * FROM exercises WHERE active = true ORDER BY lower(name)',
  );
  return rows.map((row) => ({
    id: row.id,
    slug: row.slug,
    name: row.name,
    pattern: row.pattern as ExerciseSeed['pattern'],
    primaryMuscles: row.primary_muscles,
    secondaryMuscles: row.secondary_muscles,
    equipment: parseJsonArray(row.equipment) as ExerciseSeed['equipment'],
    difficulty: row.difficulty,
    impact: row.impact as ExerciseSeed['impact'],
    contraindications: parseJsonArray(row.contraindications),
    sportTags: parseJsonArray(row.sport_tags),
    instructions: row.instructions,
    alternatives: row.alternatives,
  }));
}

export async function getRoutineRow(id: number): Promise<RoutineRow | undefined> {
  const gymId = await getDefaultGymId();
  return queryOne<RoutineRow>(
    `SELECT r.*, (m.last_name || ', ' || m.first_name) AS member_name
     FROM routines r
     JOIN members m ON m.id = r.member_id AND m.gym_id = r.gym_id
     WHERE r.id = $1 AND r.gym_id = $2`,
    [id, gymId],
  );
}

export async function getRoutine(id: number) {
  const row = await getRoutineRow(id);
  return row ? mapRoutine(row) : null;
}

export async function nextRoutineVersion(memberId: number): Promise<number> {
  const gymId = await getDefaultGymId();
  const row = await queryOne<{ max_version: number | null }>(
    'SELECT MAX(version) AS max_version FROM routines WHERE member_id = $1 AND gym_id = $2',
    [memberId, gymId],
  );
  return (row?.max_version ?? 0) + 1;
}

export async function createRoutine(params: {
  memberId: number;
  input: RoutineInput;
  plan: RoutinePlan;
  warnings: string[];
  source: 'auto' | 'manual';
  rulesVersion: string;
  seed: number;
}): Promise<number> {
  const gymId = await getDefaultGymId();

  return transaction(async () => {
    const version = await nextRoutineVersion(params.memberId);
    const row = await queryOne<{ id: number }>(
      `INSERT INTO routines (
        gym_id, member_id, version, status, source, rules_version,
        input, plan, warnings, seed
      ) VALUES ($1, $2, $3, 'final', $4, $5, $6::jsonb, $7::jsonb, $8::jsonb, $9)
      RETURNING id`,
      [
        gymId,
        params.memberId,
        version,
        params.source,
        params.rulesVersion,
        JSON.stringify(params.input),
        JSON.stringify(params.plan),
        JSON.stringify(params.warnings),
        params.seed,
      ],
    );
    return row!.id;
  });
}
