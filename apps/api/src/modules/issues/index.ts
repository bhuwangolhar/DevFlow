import { Router } from 'express';
import { createRateLimit } from '../../common/middleware/rate-limit';
import type { Env } from '../../config/env';
import type { Database } from '../../db/client';
import { createAiModule } from '../ai';
import type { Access } from '../api-tokens';
import type { JobHandler } from '../jobs';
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
import { createDuplicatesController, duplicateCheckRequest } from './duplicates.controller';
import { createDuplicatesService } from './duplicates.service';
import { createEmbeddingHandler } from './embeddings.job';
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

export function createIssueJobHandlers(env: Env, db: Database): JobHandler[] {
  return [createEmbeddingHandler({ db, ai: createAiModule(env, db) })];
}

export interface IssuesModuleDependencies {
  db: Database;
  access: Access;
  env: Env;
}

/** Mounted at /api/v1/projects/:projectId. */
export function createIssuesModule({ db, access, env }: IssuesModuleDependencies): Router {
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

  const duplicates = createDuplicatesController(
    createDuplicatesService({
      db,
      ai: createAiModule(env, db),
      threshold: env.DUPLICATE_THRESHOLD,
    }),
  );
  router.get(`${one}/duplicates`, read, requireRole('viewer'), issueRequest, duplicates.forIssue);
  // Each call asks the model, so only people who can file issues, and not too often.
  router.post(
    '/issues/duplicates',
    access.sessionOnly,
    createRateLimit(120),
    requireRole('contributor'),
    duplicateCheckRequest,
    duplicates.forDraft,
  );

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
