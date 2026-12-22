import { createLogger } from '../common/logger';
import { loadEnvOrExit } from '../config/load-env';
import { runMigrations } from './run-migrations';

const env = loadEnvOrExit();
const logger = createLogger(env);

try {
  await runMigrations(env.DATABASE_DIRECT_URL);
  logger.info('Migrations applied');
} catch (err) {
  logger.fatal({ err }, 'Migration failed');
  process.exitCode = 1;
}
