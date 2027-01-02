import {
  parsePatch,
  type CreatePullComment,
  type CreateReview,
  type PullComment,
  type Review,
  type ReviewList,
  type UserSummary,
} from '@devflow/shared';
import { ConflictError, NotFoundError, UnprocessableError } from '../../common/errors/app-error';
import { createUnitOfWork, type DbExecutor } from '../../common/unit-of-work';
import type { Database } from '../../db/client';
import { recordEvent } from '../events';
import { createProjectCatalog } from '../projects';
import { createUsersService } from '../users';
import { aggregateReviews, type Standing } from './aggregate-reviews';
import { createPullsRepository, type PullRow } from './pulls.repository';
import type { Actor } from './pulls.service';
import { createReviewsRepository, type CommentRow, type ReviewRow } from './reviews.repository';

const MAX_COMMENTS = 1000;

export function createReviewsService(db: Database) {
  const unitOfWork = createUnitOfWork(db);

  async function people(executor: DbExecutor, ids: string[]) {
    const users = await createUsersService(executor).findByIds([...new Set(ids)]);
    const byId = new Map(users.map((user) => [user.id, user]));
    return (userId: string): UserSummary => {
      const user = byId.get(userId);
      if (!user) throw new Error(`Unknown user ${userId}`);
      const { id, login, displayName, avatarUrl } = user;
      return { id, login, displayName, avatarUrl };
    };
  }

  const toReview = (row: ReviewRow, reviewer: UserSummary): Review => ({
    id: row.id,
    reviewer,
    state: row.state,
    body: row.body,
    headSha: row.headSha,
    submittedAt: row.submittedAt.toISOString(),
  });

  const toComment = (row: CommentRow, author: UserSummary, headSha: string): PullComment => ({
    id: row.id,
    parentId: row.parentId,
    author,
    filePath: row.filePath,
    line: row.line,
    side: row.side,
    headSha: row.headSha,
    isOutdated: row.headSha !== headSha,
    body: row.body,
    resolvedAt: row.resolvedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  });

  /** With `lock`, no push can change the head while the caller works. */
  async function findPull(
    executor: DbExecutor,
    projectId: string,
    number: number,
    { lock = false } = {},
  ): Promise<PullRow> {
    const repository = createPullsRepository(executor);
    const row = await (lock
      ? repository.lockByNumber(projectId, number)
      : repository.findByNumber(projectId, number));
    if (!row) throw new NotFoundError('Pull request not found');
    return row;
  }

  const requireOpen = (pull: PullRow) => {
    if (pull.status !== 'open') throw new ConflictError('The pull request is not open');
  };
  const requireHead = (pull: PullRow, headSha: string) => {
    if (pull.headSha !== headSha) {
      throw new ConflictError('The pull request has new changes. Reload and look again');
    }
  };

  const eventFor = (pull: PullRow, actor: Actor) => ({
    projectId: actor.projectId,
    actorId: actor.userId,
    entityId: pull.id,
  });

  /** The line must exist on that side of the current diff. */
  async function checkAnchor(
    executor: DbExecutor,
    pullId: string,
    { filePath, line, side }: { filePath: string; line: number; side: 'left' | 'right' },
  ): Promise<void> {
    const patch = await createReviewsRepository(executor).findPatch(pullId, filePath);
    const exists = parsePatch(patch ?? '').some((hunk) =>
      hunk.lines.some((item) => (side === 'left' ? item.oldLine : item.newLine) === line),
    );
    if (!exists) throw new UnprocessableError('That line is not part of the diff');
  }

  return {
    submit(actor: Actor, number: number, input: CreateReview): Promise<Review> {
      return unitOfWork(async (tx) => {
        const pull = await findPull(tx, actor.projectId, number, { lock: true });
        requireOpen(pull);
        requireHead(pull, input.headSha);
        if (pull.authorId === actor.userId && input.state !== 'commented') {
          throw new UnprocessableError('You cannot approve or block your own pull request');
        }
        const row = await createReviewsRepository(tx).insertReview({
          pullRequestId: pull.id,
          reviewerId: actor.userId,
          ...input,
        });
        const user = await people(tx, [actor.userId]);
        await recordEvent(tx, {
          type: 'pr.review_submitted',
          ...eventFor(pull, actor),
          payload: { number, title: pull.title, state: input.state },
        });
        return toReview(row, user(actor.userId));
      });
    },

    async list(projectId: string, number: number): Promise<ReviewList> {
      const pull = await findPull(db, projectId, number);
      const rows = await createReviewsRepository(db).listReviews(pull.id);
      const eligible = new Set(await createProjectCatalog(db).writerIds(projectId));
      const user = await people(
        db,
        rows.map((row) => row.reviewerId),
      );
      const summary = aggregateReviews(rows, pull.headSha, eligible);
      const standing = ({ reviewerId, isStale }: Standing) => ({
        user: user(reviewerId),
        isStale,
      });
      return {
        items: rows.map((row) => toReview(row, user(row.reviewerId))),
        summary: {
          approvals: summary.approvals.map(standing),
          changesRequested: summary.changesRequested.map(standing),
        },
      };
    },

    comment(actor: Actor, number: number, input: CreatePullComment): Promise<PullComment> {
      return unitOfWork(async (tx) => {
        const repository = createReviewsRepository(tx);
        const pull = await findPull(tx, actor.projectId, number, { lock: true });
        requireOpen(pull);
        if ((await repository.countComments(pull.id)) >= MAX_COMMENTS) {
          throw new UnprocessableError('This pull request has too many comments');
        }

        let anchor;
        if ('parentId' in input) {
          const parent = await repository.findComment(pull.id, input.parentId);
          if (!parent) throw new NotFoundError('Comment not found');
          // One level of replies: a reply to a reply joins the same thread.
          const { filePath, line, side, headSha } = parent;
          anchor = { filePath, line, side, headSha, parentId: parent.parentId ?? parent.id };
        } else {
          requireHead(pull, input.headSha);
          await checkAnchor(tx, pull.id, input);
          const { filePath, line, side, headSha } = input;
          anchor = { filePath, line, side, headSha, parentId: null };
        }

        const row = await repository.insertComment({
          ...anchor,
          pullRequestId: pull.id,
          authorId: actor.userId,
          body: input.body,
        });
        const user = await people(tx, [actor.userId]);
        await recordEvent(tx, {
          type: 'pr.commented',
          ...eventFor(pull, actor),
          payload: { number, title: pull.title, commentId: row.id },
        });
        return toComment(row, user(actor.userId), pull.headSha);
      });
    },

    async listComments(projectId: string, number: number): Promise<PullComment[]> {
      const pull = await findPull(db, projectId, number);
      const rows = await createReviewsRepository(db).listComments(pull.id);
      const user = await people(
        db,
        rows.map((row) => row.authorId),
      );
      return rows.map((row) => toComment(row, user(row.authorId), pull.headSha));
    },

    async setResolved(
      projectId: string,
      number: number,
      commentId: string,
      resolved: boolean,
    ): Promise<PullComment> {
      const pull = await findPull(db, projectId, number);
      const row = await createReviewsRepository(db).setResolved(pull.id, commentId, resolved);
      if (!row) throw new NotFoundError('Thread not found');
      const user = await people(db, [row.authorId]);
      return toComment(row, user(row.authorId), pull.headSha);
    },
  };
}

export type ReviewsService = ReturnType<typeof createReviewsService>;
