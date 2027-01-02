import { Router } from 'express';
import { createRateLimit } from '../../common/middleware/rate-limit';
import type { Database } from '../../db/client';
import type { Access } from '../api-tokens';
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
  access: Access;
}

/** Mounted at /api/v1/projects/:projectId. */
export function createIssuesModule({ db, access }: IssuesModuleDependencies): Router {
  const controller = createIssuesController(createIssuesService(db));
  const requireRole = createProjectGuard(db);
  const writeLimit = createRateLimit(300);
  const router = Router({ mergeParams: true });

  const read = access.sessionOrToken('issues:read');
  const edit = access.sessionOrToken('issues:write');
  const one = '/issues/:number';
  const write = [edit, writeLimit, requireRole('contributor')];

  router.get('/board', read, requireRole('viewer'), controller.board);
  router.get('/issues', read, requireRole('viewer'), listIssuesRequest, controller.list);
  router.post('/issues', ...write, createIssueRequest, controller.create);
  router.get(one, read, requireRole('viewer'), issueRequest, controller.get);
  router.patch(one, ...write, issueRequest, updateIssueRequest, controller.update);
  router.post(`${one}/move`, ...write, issueRequest, moveIssueRequest, controller.move);

  const comments = createCommentsController(createCommentsService(db));
  const list = `${one}/comments`;
  const item = `${list}/:commentId`;
  router.get(
    list,
    read,
    requireRole('viewer'),
    commentIssueRequest,
    listCommentsRequest,
    comments.list,
  );
  router.post(list, ...write, commentIssueRequest, createCommentRequest, comments.create);
  router.patch(item, ...write, commentRequest, updateCommentRequest, comments.update);
  router.delete(item, ...write, commentRequest, comments.remove);
  return router;
}
