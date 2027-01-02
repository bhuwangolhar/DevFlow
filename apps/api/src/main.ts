import { createApp } from './app';
import { toLogSafeError } from './common/errors/log-safe-error';
import { createLogger } from './common/logger';
import { createShutdownHandler } from './common/shutdown';
import { loadEnvOrExit } from './config/load-env';
import { createDb, createPool } from './db/client';
import { createDatabaseReadinessCheck } from './db/readiness';
import { runMigrations } from './db/run-migrations';
import { createRealtime } from './modules/realtime';
import { startWorker } from './start-worker';
import { createGitHubClient } from './modules/auth';

const env = loadEnvOrExit();
const logger = createLogger(env);

if (env.RUN_MIGRATIONS_ON_BOOT) {
  try {
    await runMigrations(env.DATABASE_DIRECT_URL);
    logger.info('Migrations applied');
  } catch (err) {
    logger.fatal({ err }, 'Migration failed');
    process.exit(1);
  }
}

const pool = createPool({ connectionString: env.DATABASE_URL, max: env.DB_POOL_MAX, logger });
const github =
  env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET
    ? createGitHubClient({
        clientId: env.GITHUB_CLIENT_ID,
        clientSecret: env.GITHUB_CLIENT_SECRET,
      })
    : undefined;
const db = createDb(pool);
const worker = env.RUN_WORKER_IN_API ? startWorker(env, db, logger) : undefined;
const app = createApp({
  env,
  logger,
  db,
  github,
  readinessChecks: [createDatabaseReadinessCheck(pool)],
});

const server = app.listen(env.PORT, (error?: Error) => {
  if (error) {
    logger.fatal({ err: error }, 'Failed to start server');
    process.exit(1);
  }
  logger.info({ port: env.PORT }, 'API listening');
});

const realtime = createRealtime({ server, db, env, logger });

let workerStopped: Promise<void> | undefined;
const shutdown = createShutdownHandler({
  server,
  beforeClose: async () => {
    // Stops claiming at once. Waiting for the server first would let the worker start
    // new jobs that the deadline might then cut off.
    workerStopped = worker?.stop();
    await realtime.close();
  },
  logger,
  // Longer than a job may run, and within Render's 30 s grace period.
  timeoutMs: 25_000,
  cleanups: [
    // Before the pool closes: jobs in progress still need it.
    async () => {
      await workerStopped;
    },
    async () => {
      await pool.end();
      logger.info('Database pool closed');
    },
  ],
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
process.on('uncaughtException', (err) => {
  logger.fatal({ err: toLogSafeError(err) }, 'Uncaught exception');
  process.exit(1);
});
