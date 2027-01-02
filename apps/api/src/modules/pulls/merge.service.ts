import { closingReferences, hasRole, type Pull } from '@devflow/shared';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  NotMergeableError,
} from '../../common/errors/app-error';
import { createUnitOfWork } from '../../common/unit-of-work';
import type { Database } from '../../db/client';
import { recordEvent } from '../events';
import { closeIssues } from '../issues';
import { assessPull } from './protection.service';
import { createPullsRepository } from './pulls.repository';
import { createPullMapper, type Actor } from './pulls.service';

export function createMergeService(db: Database) {
  const unitOfWork = createUnitOfWork(db);

  return {
    /**
     * The row lock makes merge, push and review on one pull request take turns, and
     * `expectedHeadSha` refuses to merge code the caller has not seen.
     */
    merge(actor: Actor, number: number, expectedHeadSha: string): Promise<Pull> {
      return unitOfWork(async (tx) => {
        const repository = createPullsRepository(tx);
        const pull = await repository.lockByNumber(actor.projectId, number);
        if (!pull) throw new NotFoundError('Pull request not found');
        if (pull.status !== 'open') throw new ConflictError('The pull request is not open');
        if (pull.headSha !== expectedHeadSha) {
          throw new ConflictError('The pull request has new changes. Reload and look again');
        }
        // Judged again inside the lock: what the caller saw on screen may be out of date.
        const { mergeable, reasons } = await assessPull(tx, pull);
        if (!mergeable) throw new NotMergeableError(reasons);

        const merged = await repository.markMerged(pull.id, actor.userId);
        const closed = await closeIssues(
          tx,
          actor.projectId,
          closingReferences(`${pull.title}\n${pull.body}`),
        );
        const dto = await createPullMapper(tx)(merged);

        // Events last: they take a lock that is held until commit.
        const event = { projectId: actor.projectId, actorId: actor.userId };
        for (const { id, from, to, number: issueNumber, title } of closed) {
          await recordEvent(tx, {
            ...event,
            type: 'issue.moved',
            entityId: id,
            payload: { number: issueNumber, title, from, to },
          });
        }
        await recordEvent(tx, {
          ...event,
          type: 'pr.merged',
          entityId: pull.id,
          payload: { number, title: pull.title, closedIssues: closed.map((issue) => issue.number) },
        });
        return dto;
      });
    },

    /** Closing without merging closes no issues. */
    close(actor: Actor, number: number): Promise<Pull> {
      return unitOfWork(async (tx) => {
        const repository = createPullsRepository(tx);
        const pull = await repository.lockByNumber(actor.projectId, number);
        if (!pull) throw new NotFoundError('Pull request not found');
        if (pull.authorId !== actor.userId && !hasRole(actor.role, 'maintainer')) {
          throw new ForbiddenError('Only the author or a maintainer can close this pull request');
        }
        if (pull.status !== 'open') throw new ConflictError('The pull request is not open');

        const dto = await createPullMapper(tx)(await repository.markClosed(pull.id));
        await recordEvent(tx, {
          type: 'pr.closed',
          projectId: actor.projectId,
          actorId: actor.userId,
          entityId: pull.id,
          payload: { number, title: pull.title },
        });
        return dto;
      });
    },
  };
}

export type MergeService = ReturnType<typeof createMergeService>;
