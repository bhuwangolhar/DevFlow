import type { Env } from './config/env';
import type { Database } from './db/client';
import { createIssueJobHandlers } from './modules/issues';
import type { JobHandler } from './modules/jobs';
import { createPullJobHandlers } from './modules/pulls';
import { createWebhookJobHandlers } from './modules/webhooks';

/** Every job handler is listed here, for the worker and for the admin retry. */
export const createJobHandlers = (env: Env, db: Database): JobHandler[] => [
  ...createWebhookJobHandlers(env, db),
  ...createPullJobHandlers(env, db),
  ...createIssueJobHandlers(env, db),
];
