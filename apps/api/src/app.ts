import cookieParser from 'cookie-parser';
import express, { type Express } from 'express';
import helmet from 'helmet';
import type { Logger } from 'pino';
import { createCors } from './common/middleware/cors';
import { errorHandler } from './common/middleware/error-handler';
import { createHttpLogger } from './common/middleware/http-logger';
import { notFoundHandler } from './common/middleware/not-found';
import { createDocsRouter } from './common/openapi/docs-router';
import type { Env } from './config/env';
import type { Database } from './db/client';
import { createAccess, createApiTokensModule, createApiTokensService } from './modules/api-tokens';
import { createAuthModule, createRequireAuth, type GitHubClient } from './modules/auth';
import { createEventsModule } from './modules/events';
import { createHealthModule, type ReadinessCheck } from './modules/health';
import { createIssuesModule } from './modules/issues';
import { createProjectsModule } from './modules/projects';
import { createBranchProtectionModule, createPullsModule } from './modules/pulls';
import { createWebhooksModule } from './modules/webhooks';
import { createJobHandlers } from './job-handlers';
import { createAdminModule } from './modules/admin';
import { buildOpenApiDocument } from './openapi';

const JSON_BODY_LIMIT = '100kb';
// These routes take a diff, so the pulls module parses them itself with a larger limit.
const DIFF_UPLOAD = /^\/api\/v1\/projects\/[^/]+\/pulls(\/\d+\/revisions)?\/?$/i;

export interface AppDependencies {
  env: Env;
  logger: Logger;
  readinessChecks?: readonly ReadinessCheck[];
  db?: Database;
  /** Absent when no OAuth app is configured. */
  github?: GitHubClient | undefined;
}

export function createApp({
  env,
  logger,
  readinessChecks = [],
  db,
  github,
}: AppDependencies): Express {
  const app = express();

  app.set('trust proxy', env.TRUST_PROXY);

  app.use(createHttpLogger(logger));
  app.use(helmet());
  app.use(createCors(env.CORS_ORIGINS));
  const json = express.json({ limit: JSON_BODY_LIMIT });
  app.use((req, res, next) => {
    if (req.method === 'POST' && DIFF_UPLOAD.test(req.path)) next();
    else json(req, res, next);
  });
  app.use(cookieParser(env.COOKIE_SECRET));

  app.get('/', (_req, res) => {
    const port = (env as { PORT?: number | string }).PORT ?? process.env.PORT ?? 3000;
    res.type('text/plain; charset=utf-8').send(`backend api running on port ${port} 🚀`);
  });

  const healthModule = createHealthModule({ readinessChecks, logger });
  app.use('/', healthModule);
  app.use('/api', healthModule);

  app.use('/api', createDocsRouter(buildOpenApiDocument()));

  if (db) {
    const requireAuth = createRequireAuth(env.JWT_ACCESS_SECRET);
    const access = createAccess(requireAuth, createApiTokensService(db));
    app.use('/api/v1/me/tokens', createApiTokensModule({ db, requireAuth }));
    app.use('/api/v1/auth', createAuthModule({ db, env, logger, github }));
    app.use(
      '/api/v1/projects/:projectId/branch-protection',
      createBranchProtectionModule({ db, access }),
    );
    app.use(
      '/api/v1/admin',
      createAdminModule({ db, env, access, handlers: createJobHandlers(env, db) }),
    );
    app.use('/api/v1/projects/:projectId/webhooks', createWebhooksModule({ db, env, access }));
    app.use('/api/v1/projects/:projectId/pulls', createPullsModule({ db, access }));
    app.use('/api/v1/projects/:projectId/events', createEventsModule({ db, requireAuth }));
    app.use('/api/v1/projects/:projectId', createIssuesModule({ db, access, env }));
    app.use('/api/v1/projects', createProjectsModule({ db, requireAuth }));
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
