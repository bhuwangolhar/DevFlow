import { Router } from 'express';
import { createRateLimit } from '../../common/middleware/rate-limit';
import type { Env } from '../../config/env';
import type { Database } from '../../db/client';
import type { Access } from '../api-tokens';
import type { JobHandler } from '../jobs';
import { createAdminController, listJobsRequest, retryJobRequest } from './admin.controller';
import { createAdminService } from './admin.service';

export { registerAdminPaths } from './admin.openapi';

/** Mounted at /api/v1/admin. Sessions only: no API token reaches it. */
export function createAdminModule({
  db,
  env,
  access,
  handlers,
}: {
  db: Database;
  env: Env;
  access: Access;
  handlers: readonly JobHandler[];
}): Router {
  const controller = createAdminController(
    createAdminService({ db, handlers, adminLogins: env.ADMIN_LOGINS }),
  );
  const admin = [access.sessionOnly, controller.requireAdmin];
  const router = Router();
  router.get('/status', access.sessionOnly, controller.status);
  router.get('/jobs', ...admin, listJobsRequest, controller.list);
  router.post(
    '/jobs/:id/retry',
    access.sessionOnly,
    createRateLimit(60),
    controller.requireAdmin,
    retryJobRequest,
    controller.retry,
  );
  return router;
}
