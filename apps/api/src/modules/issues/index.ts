import { Router, type RequestHandler } from 'express';
import { createRateLimit } from '../../common/middleware/rate-limit';
import type { Database } from '../../db/client';
import { createProjectGuard } from '../projects';
import { createIssuesController } from './issues.controller';
import {
  createIssueRequest,
  issueRequest,
  listIssuesRequest,
  moveIssueRequest,
  updateIssueRequest,
} from './issues.schemas';
import { createIssuesService } from './issues.service';

export { registerIssuePaths } from './issues.openapi';

export interface IssuesModuleDependencies {
  db: Database;
  requireAuth: RequestHandler;
}

/** Mounted at /api/v1/projects/:projectId. */
export function createIssuesModule({ db, requireAuth }: IssuesModuleDependencies): Router {
  const controller = createIssuesController(createIssuesService(db));
  const requireRole = createProjectGuard(db);
  const writeLimit = createRateLimit(300);
  const router = Router({ mergeParams: true });

  router.use(requireAuth);
  const one = '/issues/:number';
  const write = [writeLimit, requireRole('contributor')];

  router.get('/board', requireRole('viewer'), controller.board);
  router.get('/issues', requireRole('viewer'), listIssuesRequest, controller.list);
  router.post('/issues', ...write, createIssueRequest, controller.create);
  router.get(one, requireRole('viewer'), issueRequest, controller.get);
  router.patch(one, ...write, issueRequest, updateIssueRequest, controller.update);
  router.post(`${one}/move`, ...write, issueRequest, moveIssueRequest, controller.move);
  return router;
}
