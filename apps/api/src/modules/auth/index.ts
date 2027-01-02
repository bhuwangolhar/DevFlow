import type { Router } from 'express';
import type { Logger } from 'pino';
import type { Env } from '../../config/env';
import type { Database } from '../../db/client';
import { createAuthController } from './auth.controller';
import { createAuthRouter } from './auth.routes';
import { createAuthService } from './auth.service';
import type { GitHubClient } from './github-client';

export { createRequireAuth, getUserId } from './auth.middleware';
export { verifySession } from './tokens';
export { registerAuthPaths } from './auth.openapi';
export { createGitHubClient, type GitHubClient } from './github-client';

export interface AuthModuleDependencies {
  db: Database;
  env: Env;
  logger: Logger;
  github: GitHubClient | undefined;
}

export function createAuthModule({ db, env, logger, github }: AuthModuleDependencies): Router {
  const service = createAuthService(db, env.JWT_ACCESS_SECRET);
  const controller = createAuthController({ service, env, logger, github });
  return createAuthRouter(controller, env.JWT_ACCESS_SECRET);
}
export { signAccessToken } from './tokens';
