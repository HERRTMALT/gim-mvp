import { AsyncLocalStorage } from 'node:async_hooks';
import { env } from '../../config/env';
import { queryOne } from './index';

/**
 * Alcance del gimnasio por request. `requireAuth` lo establece con el `gym_id`
 * del actor autenticado; los repositorios lo leen con `getDefaultGymId()`.
 *
 * Sin actor (seed, migraciones, tests previos al login) se usa el gimnasio por
 * defecto de `GYM_SLUG`, igual que antes de la migración multi-usuario.
 */
type TenantStore = { gymId: number };

const tenantStorage = new AsyncLocalStorage<TenantStore>();
let cachedGymId: Promise<number> | undefined;

export function runWithTenant<T>(gymId: number, fn: () => T): T {
  return tenantStorage.run({ gymId }, fn);
}

async function loadDefaultGymId(): Promise<number> {
  const gym = await queryOne<{ id: number }>('SELECT id FROM gyms WHERE slug = $1', [env.GYM_SLUG]);

  if (!gym) {
    throw new Error(
      `No existe el gimnasio "${env.GYM_SLUG}". Ejecutá "npm run db:setup" para crearlo.`,
    );
  }

  return gym.id;
}

export function getDefaultGymId(): Promise<number> {
  const tenant = tenantStorage.getStore();
  if (tenant) return Promise.resolve(tenant.gymId);

  if (!cachedGymId) {
    cachedGymId = loadDefaultGymId().catch((error) => {
      cachedGymId = undefined;
      throw error;
    });
  }
  return cachedGymId;
}

export function resetDefaultGymId(): void {
  cachedGymId = undefined;
}
