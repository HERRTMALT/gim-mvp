import { queryAll, queryOne } from '../../infra/db';

export type GymRow = {
  id: number;
  name: string;
  slug: string;
  status: string;
  plan: string;
  member_portal_enabled: boolean;
  created_at: string | Date;
};

export type AdminRow = {
  id: number;
  email: string;
  gym_id: number;
  status: string;
  created_at: string | Date;
  gym_name: string | null;
};

export function listGyms(): Promise<GymRow[]> {
  return queryAll<GymRow>(
    `SELECT id, name, slug, status, plan, member_portal_enabled, created_at
     FROM gyms ORDER BY name`,
  );
}

export function listAdmins(): Promise<AdminRow[]> {
  return queryAll<AdminRow>(
    `SELECT u.id, u.email, u.gym_id, u.status, u.created_at, g.name AS gym_name
     FROM users u
     LEFT JOIN gyms g ON g.id = u.gym_id
     WHERE u.role = 'admin'
     ORDER BY u.created_at DESC`,
  );
}

export function getGymById(id: number): Promise<{ id: number; status: string } | undefined> {
  return queryOne('SELECT id, status FROM gyms WHERE id = $1', [id]);
}

export function createAdmin(
  email: string,
  passwordHash: string,
  gymId: number,
): Promise<{ id: number; email: string; gym_id: number; status: string } | undefined> {
  return queryOne(
    `INSERT INTO users (gym_id, email, password_hash, role, status, must_change_password)
     VALUES ($1, $2, $3, 'admin', 'active', false)
     RETURNING id, email, gym_id, status`,
    [gymId, email, passwordHash],
  );
}
