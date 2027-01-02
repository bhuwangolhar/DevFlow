import type { BranchRule, Mergeability } from '@devflow/shared';
import { NotFoundError } from '../../common/errors/app-error';
import { createUnitOfWork, type DbExecutor } from '../../common/unit-of-work';
import type { Database } from '../../db/client';
import { createProjectCatalog } from '../projects';
import { aggregateReviews } from './aggregate-reviews';
import { createChecksRepository } from './checks.repository';
import { combineRules, evaluateMergeability } from './mergeability';
import { createProtectionRepository } from './protection.repository';
import { createPullsRepository, type PullRow } from './pulls.repository';
import { createReviewsRepository } from './reviews.repository';

/**
 * Reads everything the decision depends on through the caller's executor. A merge passes its
 * transaction, after locking the pull request row.
 */
export async function assessPull(executor: DbExecutor, pull: PullRow): Promise<Mergeability> {
  const rules = await createProtectionRepository(executor).list(pull.projectId);
  const reviews = await createReviewsRepository(executor).listReviews(pull.id);
  const reviewers = new Set(await createProjectCatalog(executor).writerIds(pull.projectId));
  const checks = await createChecksRepository(executor).listForHead(pull.id, pull.headSha);

  return evaluateMergeability({
    isDraft: pull.isDraft,
    policy: combineRules(rules, pull.targetBranch),
    ...aggregateReviews(reviews, pull.headSha, reviewers),
    checks,
  });
}

export function createProtectionService(db: Database) {
  const unitOfWork = createUnitOfWork(db);
  return {
    list: (projectId: string): Promise<BranchRule[]> =>
      createProtectionRepository(db).list(projectId),

    replace(projectId: string, rules: BranchRule[]): Promise<BranchRule[]> {
      return unitOfWork(async (tx) => {
        // Two people saving at once take turns instead of colliding on the unique index.
        await createProjectCatalog(tx).lockSequence(projectId);
        const repository = createProtectionRepository(tx);
        await repository.replace(projectId, rules);
        return repository.list(projectId);
      });
    },

    async mergeability(projectId: string, number: number): Promise<Mergeability> {
      const pull = await createPullsRepository(db).findByNumber(projectId, number);
      if (!pull) throw new NotFoundError('Pull request not found');
      // A merged or closed pull request has no merge left to decide.
      if (pull.status !== 'open') return { mergeable: false, reasons: [] };
      return assessPull(db, pull);
    },
  };
}

export type ProtectionService = ReturnType<typeof createProtectionService>;
