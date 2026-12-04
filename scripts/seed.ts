import { closeDb } from '../src/server/infra/db';
import { runMigrations } from '../src/server/infra/db/migrate';
import { seedDatabase } from '../src/server/infra/db/seed';

await runMigrations();
await seedDatabase();
await closeDb();
console.log('Datos iniciales cargados');
