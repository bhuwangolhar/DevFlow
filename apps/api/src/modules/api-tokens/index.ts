import { Router, type RequestHandler } from 'express';
import { createRateLimit } from '../../common/middleware/rate-limit';
import type { Database } from '../../db/client';
import {
  createApiTokensController,
  createTokenRequest,
  revokeTokenRequest,
} from './api-tokens.controller';
import { createApiTokensService } from './api-tokens.service';

export { createAccess, getTokenId, type Access } from './access';
export { registerTokenPaths } from './api-tokens.openapi';
export { createApiTokensService } from './api-tokens.service';

/** Mounted at /api/v1/me/tokens. Sessions only: a token must not be able to mint tokens. */
export function createApiTokensModule({
  db,
  requireAuth,
}: {
  db: Database;
  requireAuth: RequestHandler;
}): Router {
  const controller = createApiTokensController(createApiTokensService(db));
  const writeLimit = createRateLimit(30);
  const router = Router();
  router.use(requireAuth, (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  router.get('/', controller.list);
  router.post('/', writeLimit, createTokenRequest, controller.create);
  router.delete('/:id', writeLimit, revokeTokenRequest, controller.revoke);
  return router;
}
