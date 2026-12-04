import type { DashboardData, RoutinePlan } from '../../../shared/types';
import { queryAll, queryOne } from '../../infra/db';
import { getDefaultGymId } from '../../infra/db/tenant';
import { firstDayOfMonth, plusDays, toIso, today } from '../../shared/dates';

async function count(sql: string, params: Array<string | number>): Promise<number> {
  const row = await queryOne<{ count: number }>(sql, params);
  return row?.count ?? 0;
}

export async function getDashboard(): Promise<DashboardData> {
  const gymId = await getDefaultGymId();
  const currentDate = today();
  const nextWeek = plusDays(currentDate, 7);
  const monthStart = firstDayOfMonth();

  const [
    activeMembers,
    expiringSoon,
    newThisMonth,
    totalMembers,
    withoutMembership,
    planDistributionRows,
    recentMembersRows,
    recentRoutinesRows,
    expiringMembersRows,
  ] = await Promise.all([
    count(
      `SELECT COUNT(*) AS count
       FROM members m
       WHERE m.gym_id = $2
         AND m.status = 'active'
         AND EXISTS (
           SELECT 1 FROM memberships ms
           WHERE ms.member_id = m.id
             AND ms.gym_id = m.gym_id
             AND ms.status = 'active'
             AND ms.ends_on >= $1::date
         )`,
      [currentDate, gymId],
    ),
    count(
      `SELECT COUNT(*) AS count
       FROM members m
       JOIN memberships ms ON ms.member_id = m.id AND ms.gym_id = m.gym_id
       WHERE m.gym_id = $3
         AND m.status = 'active'
         AND ms.status = 'active'
         AND ms.ends_on >= $1::date AND ms.ends_on <= $2::date`,
      [currentDate, nextWeek, gymId],
    ),
    count(
      `SELECT COUNT(*) AS count
       FROM members
       WHERE gym_id = $2
         AND status != 'archived'
         AND date(created_at) >= $1::date`,
      [monthStart, gymId],
    ),
    count("SELECT COUNT(*) AS count FROM members WHERE gym_id = $1 AND status != 'archived'", [
      gymId,
    ]),
    count(
      `SELECT COUNT(*) AS count
       FROM members m
       WHERE m.gym_id = $2
         AND m.status = 'active'
         AND NOT EXISTS (
           SELECT 1 FROM memberships ms
           WHERE ms.member_id = m.id
             AND ms.gym_id = m.gym_id
             AND ms.status = 'active'
             AND ms.ends_on >= $1::date
         )`,
      [currentDate, gymId],
    ),
    queryAll<{
      plan_name: string;
      days_per_week: number;
      count: number;
    }>(
      `SELECT p.name AS plan_name, p.days_per_week, COUNT(DISTINCT m.id) AS count
       FROM members m
       JOIN memberships ms ON ms.member_id = m.id AND ms.gym_id = m.gym_id
       JOIN plans p ON p.id = ms.plan_id AND p.gym_id = ms.gym_id
       WHERE m.gym_id = $2
         AND m.status = 'active'
         AND ms.status = 'active'
         AND ms.ends_on >= $1::date
       GROUP BY p.id, p.name, p.days_per_week
       ORDER BY p.days_per_week`,
      [currentDate, gymId],
    ),
    queryAll<{
      id: number;
      first_name: string;
      last_name: string;
      created_at: string | Date;
    }>(
      `SELECT id, first_name, last_name, created_at
       FROM members
       WHERE gym_id = $1 AND status != 'archived'
       ORDER BY id DESC
       LIMIT 5`,
      [gymId],
    ),
    queryAll<{
      id: number;
      member_id: number;
      member_name: string;
      version: number;
      plan: unknown;
      created_at: string | Date;
    }>(
      `SELECT r.id, r.member_id, (m.last_name || ', ' || m.first_name) AS member_name,
              r.version, r.plan, r.created_at
       FROM routines r
       JOIN members m ON m.id = r.member_id AND m.gym_id = r.gym_id
       WHERE r.gym_id = $1
       ORDER BY r.id DESC
       LIMIT 5`,
      [gymId],
    ),
    queryAll<{
      id: number;
      first_name: string;
      last_name: string;
      phone: string | null;
      plan_name: string;
      ends_on: string;
    }>(
      `SELECT m.id, m.first_name, m.last_name, m.phone, p.name AS plan_name, ms.ends_on
       FROM members m
       JOIN memberships ms ON ms.member_id = m.id AND ms.gym_id = m.gym_id
       JOIN plans p ON p.id = ms.plan_id AND p.gym_id = ms.gym_id
       WHERE m.gym_id = $3
         AND m.status = 'active'
         AND ms.status = 'active'
         AND ms.ends_on >= $1::date AND ms.ends_on <= $2::date
       ORDER BY ms.ends_on ASC
       LIMIT 10`,
      [currentDate, nextWeek, gymId],
    ),
  ]);

  const planDistribution = planDistributionRows.map((row) => ({
    planName: row.plan_name,
    daysPerWeek: row.days_per_week,
    count: row.count,
  }));

  const recentMembers = recentMembersRows.map((row) => ({
    id: row.id,
    firstName: row.first_name,
    lastName: row.last_name,
    createdAt: toIso(row.created_at),
  }));

  const recentRoutines = recentRoutinesRows.map((row) => {
    const plan = row.plan as RoutinePlan;
    return {
      id: row.id,
      memberId: row.member_id,
      memberName: row.member_name,
      version: row.version,
      goalLabel: plan.summary.goalLabel,
      createdAt: toIso(row.created_at),
    };
  });

  const expiringMembers = expiringMembersRows.map((row) => ({
    id: row.id,
    firstName: row.first_name,
    lastName: row.last_name,
    phone: row.phone,
    planName: row.plan_name,
    endsOn: row.ends_on,
  }));

  return {
    today: currentDate,
    activeMembers,
    expiringSoon,
    newThisMonth,
    totalMembers,
    withoutMembership,
    planDistribution,
    recentMembers,
    recentRoutines,
    expiringMembers,
  };
}
