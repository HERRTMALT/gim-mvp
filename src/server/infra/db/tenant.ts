import { env } from '../../config/env';
import { queryOne } from './index';

/**
 * Mientras la app siga siendo de un único gimnasio, todos los repositorios
 * filtran por el gimnasio por defecto. El seed lo crea con `GYM_SLUG`
 * (`default` si no se configura).
 */
let cachedGymId: Promise<number> | undefined;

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
