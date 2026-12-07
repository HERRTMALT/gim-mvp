import type { WorkoutLog } from '../../../shared/types';
import { queryAll, queryOne } from '../../infra/db';
import { getDefaultGymId } from '../../infra/db/tenant';
import { mapWorkoutLog, type WorkoutLogRow } from '../../shared/mappers';

export async function upsertWorkoutLog(params: {
  memberId: number;
  routineId: number;
  routineVersion: number;
  performedOn: string;
  dayIndex: number;
  durationMinutes: number | null;
  notes: string;
}): Promise<WorkoutLog> {
  const gymId = await getDefaultGymId();
  const row = await queryOne<WorkoutLogRow>(
    `INSERT INTO workout_logs (
       gym_id, member_id, routine_id, routine_version,
       performed_on, day_index, completed, duration_minutes, notes
     ) VALUES ($1, $2, $3, $4, $5, $6, true, $7, $8)
     ON CONFLICT (member_id, routine_id, routine_version, performed_on, day_index)
     DO UPDATE SET
       completed = true,
       duration_minutes = excluded.duration_minutes,
       notes = excluded.notes
     RETURNING *`,
    [
      gymId,
      params.memberId,
      params.routineId,
      params.routineVersion,
      params.performedOn,
      params.dayIndex,
      params.durationMinutes,
      params.notes,
    ],
  );
  return mapWorkoutLog(row!);
}

export async function listWorkoutLogs(
  memberId: number,
  from: string,
  to: string,
): Promise<WorkoutLog[]> {
  const gymId = await getDefaultGymId();
  const rows = await queryAll<WorkoutLogRow>(
    `SELECT *
     FROM workout_logs
     WHERE gym_id = $1 AND member_id = $2 AND performed_on BETWEEN $3 AND $4
     ORDER BY performed_on DESC, day_index`,
    [gymId, memberId, from, to],
  );
  return rows.map(mapWorkoutLog);
}

export async function deleteWorkoutLog(memberId: number, id: number): Promise<boolean> {
  const gymId = await getDefaultGymId();
  const row = await queryOne<{ id: number }>(
    `DELETE FROM workout_logs
     WHERE id = $1 AND gym_id = $2 AND member_id = $3
     RETURNING id`,
    [id, gymId, memberId],
  );
  return Boolean(row);
}
