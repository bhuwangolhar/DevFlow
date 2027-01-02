import { Router, type RequestHandler } from 'express';
import { createRateLimit } from '../../common/middleware/rate-limit';
import type { Database } from '../../db/client';
import { createProjectGuard } from '../projects';
import { createIssuesController } from './issues.controller';
import {
  createIssueRequest,
  issueRequest,
  listIssuesRequest,
  updateIssueRequest,
} from './issues.schemas';
import { createIssuesService } from './issues.service';

export { registerIssuePaths } from './issues.openapi';

export interface IssuesModuleDependencies {
  db: Database;
  requireAuth: RequestHandler;
}

/** Mounted at /api/v1/projects/:projectId/issues. */
export function createIssuesModule({ db, requireAuth }: IssuesModuleDependencies): Router {
  const controller = createIssuesController(createIssuesService(db));
  const requireRole = createProjectGuard(db);
  const writeLimit = createRateLimit(100);
  const router = Router({ mergeParams: true });

  router.use(requireAuth);
  router.get('/', requireRole('viewer'), listIssuesRequest, controller.list);
  router.post('/', writeLimit, requireRole('contributor'), createIssueRequest, controller.create);
  router.get('/:number', requireRole('viewer'), issueRequest, controller.get);
  router.patch(
    '/:number',
    writeLimit,
    requireRole('contributor'),
    issueRequest,
    updateIssueRequest,
    controller.update,
  );
  return router;
}
