import { execute, queryOne } from '../../infra/db';
import { getDefaultGymId } from '../../infra/db/tenant';

export type GymPortalRow = {
  member_portal_enabled: boolean;
  member_portal_password_hash: string;
};

export async function getPortalSettings(): Promise<GymPortalRow | undefined> {
  const gymId = await getDefaultGymId();
  return queryOne<GymPortalRow>(
    'SELECT member_portal_enabled, member_portal_password_hash FROM gyms WHERE id = $1',
    [gymId],
  );
}

export async function updatePortalSettings(
  enabled: boolean,
  passwordHash: string | null,
): Promise<void> {
  const gymId = await getDefaultGymId();
  await execute(
    `UPDATE gyms
     SET member_portal_enabled = $1,
         member_portal_password_hash = COALESCE($2, member_portal_password_hash)
     WHERE id = $3`,
    [enabled, passwordHash, gymId],
  );
}
