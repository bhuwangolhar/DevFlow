import { toLogSafeError } from '../common/errors/log-safe-error';
import { createLogger } from '../common/logger';
import { loadEnvOrExit } from '../config/load-env';
import { createDb, createPool } from './client';
import { seedDatabase } from './seeds/seed-database';

const env = loadEnvOrExit();
const logger = createLogger(env);
const pool = createPool({ connectionString: env.DATABASE_URL, max: 1, logger });

try {
  await seedDatabase(createDb(pool));
  logger.info('Database seeded');
} catch (err) {
  logger.fatal({ err: toLogSafeError(err) }, 'Seeding failed');
  process.exitCode = 1;
} finally {
  await pool.end();
}
