import { toLogSafeError } from './common/errors/log-safe-error';
import { createLogger } from './common/logger';
import { createShutdownHandler } from './common/shutdown';
import { loadEnvOrExit } from './config/load-env';
import { createDb, createPool } from './db/client';
import { startWorker } from './start-worker';

const env = loadEnvOrExit();
const logger = createLogger(env);
const pool = createPool({ connectionString: env.DATABASE_URL, max: env.DB_POOL_MAX, logger });
const worker = startWorker(env, createDb(pool), logger);

const shutdown = createShutdownHandler({
  logger,
  timeoutMs: 25_000,
  cleanups: [() => worker.stop(), () => pool.end()],
});
process.on('SIGTERM', () => {
  void shutdown('SIGTERM');
});
process.on('SIGINT', () => {
  void shutdown('SIGINT');
});
process.on('unhandledRejection', (reason) => {
  logger.fatal({ err: toLogSafeError(reason) }, 'Unhandled promise rejection');
  process.exit(1);
});
