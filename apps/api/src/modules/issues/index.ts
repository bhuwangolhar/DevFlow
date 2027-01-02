import { Router, type RequestHandler } from 'express';
import { createRateLimit } from '../../common/middleware/rate-limit';
import type { Database } from '../../db/client';
import { createProjectGuard } from '../projects';
import {
  commentIssueRequest,
  commentRequest,
  createCommentRequest,
  createCommentsController,
  listCommentsRequest,
  updateCommentRequest,
} from './comments.controller';
import { createCommentsService } from './comments.service';
import { createIssuesController } from './issues.controller';
import {
  createIssueRequest,
  issueRequest,
  listIssuesRequest,
  moveIssueRequest,
  updateIssueRequest,
} from './issues.schemas';
import { createIssuesService } from './issues.service';

export { registerCommentPaths } from './comments.openapi';
export { closeIssues, type ClosedIssue } from './close-issues';
export { createIssuesService } from './issues.service';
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

  const comments = createCommentsController(createCommentsService(db));
  const list = `${one}/comments`;
  const item = `${list}/:commentId`;
  router.get(list, requireRole('viewer'), commentIssueRequest, listCommentsRequest, comments.list);
  router.post(list, ...write, commentIssueRequest, createCommentRequest, comments.create);
  router.patch(item, ...write, commentRequest, updateCommentRequest, comments.update);
  router.delete(item, ...write, commentRequest, comments.remove);
  return router;
}
