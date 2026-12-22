import { runMigrations } from '../db/run-migrations';
import { getTestDatabaseUrl } from './database-url';
import { ensureDatabase } from './ensure-database';

export default async function globalSetup(): Promise<void> {
  const url = getTestDatabaseUrl();
  try {
    await ensureDatabase(url);
  } catch (error) {
    throw new Error('Cannot reach Postgres. Run: docker compose up -d --wait postgres', {
      cause: error,
    });
  }
  await runMigrations(url);
}
