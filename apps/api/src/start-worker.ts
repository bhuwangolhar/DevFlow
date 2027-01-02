import { randomUUID } from 'node:crypto';
import { hostname } from 'node:os';
import type { Logger } from 'pino';
import type { Env } from './config/env';
import type { Database } from './db/client';
import { createJobQueue, createWorker, type Worker } from './modules/jobs';
import { createIssueJobHandlers } from './modules/issues';
import { createPullJobHandlers } from './modules/pulls';
import { createWebhookJobHandlers } from './modules/webhooks';

/** Shared by worker.ts and, on Render's free tier, the API process. */
export function startWorker(env: Env, db: Database, logger: Logger): Worker {
  const workerId = `${hostname()}-${String(process.pid)}-${randomUUID().slice(0, 8)}`;
  const worker = createWorker({
    queue: createJobQueue(db, workerId),
    // Every job handler is listed here.
    handlers: [
      ...createWebhookJobHandlers(env, db),
      ...createPullJobHandlers(env, db),
      ...createIssueJobHandlers(env, db),
    ],
    logger: logger.child({ workerId }),
    pollMs: env.JOB_POLL_MS,
  });
  worker.start();
  return worker;
}
