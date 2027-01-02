import express, { Router } from 'express';
import { createRateLimit } from '../../common/middleware/rate-limit';
import type { Database } from '../../db/client';
import type { Env } from '../../config/env';
import { createAiModule } from '../ai';
import type { Access } from '../api-tokens';
import type { JobHandler } from '../jobs';
import { createProjectGuard } from '../projects';
import { createAiSummaryController } from './ai-summary.controller';
import { createPrSummaryHandler } from './ai-summary.job';
import { createAiSummaryService } from './ai-summary.service';
import { createChecksController, reportCheckRequest } from './checks.controller';
import { createChecksService } from './checks.service';
import {
  createPullRequest,
  createPullsController,
  createRevisionRequest,
  listPullsRequest,
  mergeRequest,
  pullRequest,
} from './pulls.controller';
import { createProtectionController, replaceRulesRequest } from './protection.controller';
import { createProtectionService } from './protection.service';
import { createMergeService } from './merge.service';
import { createPullsService } from './pulls.service';
import {
  createCommentRequest,
  createReviewRequest,
  createReviewsController,
  threadRequest,
} from './reviews.controller';
import { createReviewsService } from './reviews.service';

export { createProtectionService } from './protection.service';
export { createPullsService } from './pulls.service';
export { createReviewsService } from './reviews.service';
export { registerPullPaths } from './pulls.openapi';

export function createPullJobHandlers(env: Env, db: Database): JobHandler[] {
  return [createPrSummaryHandler({ db, ai: createAiModule(env, db) })];
}

/** A diff is far bigger than other bodies. It is parsed only after the caller is authorised. */
const DIFF_BODY_LIMIT = '2mb';

/** Mounted at /api/v1/projects/:projectId/pulls. */
export function createPullsModule({ db, access }: { db: Database; access: Access }): Router {
  const controller = createPullsController(createPullsService(db), createMergeService(db));
  const requireRole = createProjectGuard(db);
  const writeLimit = createRateLimit(100);
  const write = [writeLimit, requireRole('contributor')];
  const diffBody = express.json({ limit: DIFF_BODY_LIMIT });
  const router = Router({ mergeParams: true });

  const read = access.sessionOrToken('pulls:read');
  const edit = access.sessionOrToken('pulls:write');
  router.get('/', read, requireRole('viewer'), listPullsRequest, controller.list);
  router.post('/', edit, ...write, diffBody, createPullRequest, controller.create);
  router.get('/:number', read, requireRole('viewer'), pullRequest, controller.get);
  router.get('/:number/files', read, requireRole('viewer'), pullRequest, controller.files);
  router.post(
    '/:number/revisions',
    edit,
    ...write,
    diffBody,
    pullRequest,
    createRevisionRequest,
    controller.addRevision,
  );
  router.post('/:number/ready', edit, ...write, pullRequest, controller.markReady);
  // Merging stays a human action: no token can do it.
  router.post(
    '/:number/merge',
    access.sessionOnly,
    writeLimit,
    requireRole('maintainer'),
    pullRequest,
    mergeRequest,
    controller.merge,
  );
  router.post('/:number/close', edit, ...write, pullRequest, controller.close);

  const reviews = createReviewsController(createReviewsService(db));
  const view = [read, requireRole('viewer'), pullRequest];
  const thread = '/:number/comments/:commentId';
  router.get('/:number/reviews', ...view, reviews.list);
  router.post('/:number/reviews', edit, ...write, pullRequest, createReviewRequest, reviews.submit);
  router.get('/:number/comments', ...view, reviews.listComments);
  router.post(
    '/:number/comments',
    edit,
    ...write,
    pullRequest,
    createCommentRequest,
    reviews.comment,
  );
  router.post(`${thread}/resolve`, edit, ...write, threadRequest, reviews.resolve);
  router.post(`${thread}/unresolve`, edit, ...write, threadRequest, reviews.unresolve);

  const protection = createProtectionController(createProtectionService(db));
  router.get('/:number/mergeability', ...view, protection.mergeability);

  const summaries = createAiSummaryController(createAiSummaryService(db));
  router.get('/:number/ai-summary', ...view, summaries.get);
  // A person's click only: each one spends part of the project's daily allowance.
  router.post(
    '/:number/ai-summary/regenerate',
    access.sessionOnly,
    createRateLimit(20),
    requireRole('contributor'),
    pullRequest,
    summaries.regenerate,
  );

  const checks = createChecksController(createChecksService(db));
  router.get('/:number/checks', ...view, checks.list);
  router.post(
    '/:number/checks',
    access.tokenOnly('checks:write'),
    createRateLimit(300),
    requireRole('contributor'),
    pullRequest,
    reportCheckRequest,
    checks.report,
  );
  return router;
}

/** Mounted at /api/v1/projects/:projectId/branch-protection. Sessions only. */
export function createBranchProtectionModule({
  db,
  access,
}: {
  db: Database;
  access: Access;
}): Router {
  const controller = createProtectionController(createProtectionService(db));
  const requireRole = createProjectGuard(db);
  const router = Router({ mergeParams: true });
  router.get('/', access.sessionOnly, requireRole('viewer'), controller.list);
  router.put(
    '/',
    access.sessionOnly,
    createRateLimit(60),
    requireRole('maintainer'),
    replaceRulesRequest,
    controller.replace,
  );
  return router;
}
