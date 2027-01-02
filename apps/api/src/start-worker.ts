import { randomUUID } from 'node:crypto';
import { hostname } from 'node:os';
import type { Logger } from 'pino';
import type { Env } from './config/env';
import type { Database } from './db/client';
import { createJobHandlers } from './job-handlers';
import { createJobQueue, createWorker, type Worker } from './modules/jobs';

/** Shared by worker.ts and, on Render's free tier, the API process. */
export function startWorker(env: Env, db: Database, logger: Logger): Worker {
  const workerId = `${hostname()}-${String(process.pid)}-${randomUUID().slice(0, 8)}`;
  const worker = createWorker({
    queue: createJobQueue(db, workerId),
    handlers: createJobHandlers(env, db),
    logger: logger.child({ workerId }),
    pollMs: env.JOB_POLL_MS,
  });
  worker.start();
  return worker;
}
