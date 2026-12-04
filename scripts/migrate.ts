import { closeDb } from '../src/server/infra/db';
import { runMigrations } from '../src/server/infra/db/migrate';

await runMigrations();
await closeDb();
console.log('Migraciones al día');
