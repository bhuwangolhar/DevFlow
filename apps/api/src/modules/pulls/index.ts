import express, { Router, type RequestHandler } from 'express';
import { createRateLimit } from '../../common/middleware/rate-limit';
import type { Database } from '../../db/client';
import { createProjectGuard } from '../projects';
import {
  createPullRequest,
  createPullsController,
  createRevisionRequest,
  listPullsRequest,
  mergeRequest,
  pullRequest,
} from './pulls.controller';
import { createMergeService } from './merge.service';
import { createPullsService } from './pulls.service';
import {
  createCommentRequest,
  createReviewRequest,
  createReviewsController,
  threadRequest,
} from './reviews.controller';
import { createReviewsService } from './reviews.service';

export { createPullsService } from './pulls.service';
export { createReviewsService } from './reviews.service';
export { registerPullPaths } from './pulls.openapi';

/** A diff is far bigger than other bodies. It is parsed only after the caller is authorised. */
const DIFF_BODY_LIMIT = '2mb';

/** Mounted at /api/v1/projects/:projectId/pulls. */
export function createPullsModule({
  db,
  requireAuth,
}: {
  db: Database;
  requireAuth: RequestHandler;
}): Router {
  const controller = createPullsController(createPullsService(db), createMergeService(db));
  const requireRole = createProjectGuard(db);
  const writeLimit = createRateLimit(100);
  const write = [writeLimit, requireRole('contributor')];
  const diffBody = express.json({ limit: DIFF_BODY_LIMIT });
  const router = Router({ mergeParams: true });

  router.use(requireAuth);
  router.get('/', requireRole('viewer'), listPullsRequest, controller.list);
  router.post('/', ...write, diffBody, createPullRequest, controller.create);
  router.get('/:number', requireRole('viewer'), pullRequest, controller.get);
  router.get('/:number/files', requireRole('viewer'), pullRequest, controller.files);
  router.post(
    '/:number/revisions',
    ...write,
    diffBody,
    pullRequest,
    createRevisionRequest,
    controller.addRevision,
  );
  router.post('/:number/ready', ...write, pullRequest, controller.markReady);

  router.post(
    '/:number/merge',
    writeLimit,
    requireRole('maintainer'),
    pullRequest,
    mergeRequest,
    controller.merge,
  );
  router.post('/:number/close', ...write, pullRequest, controller.close);

  const reviews = createReviewsController(createReviewsService(db));
  const read = [requireRole('viewer'), pullRequest];
  const thread = '/:number/comments/:commentId';
  router.get('/:number/reviews', ...read, reviews.list);
  router.post('/:number/reviews', ...write, pullRequest, createReviewRequest, reviews.submit);
  router.get('/:number/comments', ...read, reviews.listComments);
  router.post('/:number/comments', ...write, pullRequest, createCommentRequest, reviews.comment);
  router.post(`${thread}/resolve`, ...write, threadRequest, reviews.resolve);
  router.post(`${thread}/unresolve`, ...write, threadRequest, reviews.unresolve);
  return router;
}
