import { prSummarySchema, prSummaryViewSchema, type PrSummaryView } from '@devflow/shared';
import { ConflictError, NotFoundError } from '../../common/errors/app-error';
import { createUnitOfWork, type DbExecutor } from '../../common/unit-of-work';
import type { Database } from '../../db/client';
import { queuePrSummary } from './ai-summary.queue';
import { createAiSummaryRepository } from './ai-summary.repository';
import { createPullsRepository, type PullRow } from './pulls.repository';

async function toView(db: DbExecutor, pull: PullRow): Promise<PrSummaryView> {
  const repository = createAiSummaryRepository(db);
  const current = await repository.find(pull.id, pull.headSha);
  const shown = current?.result ? current : await repository.latestWithResult(pull.id);
  return prSummaryViewSchema.parse({
    status: current?.status ?? 'none',
    error: current?.error ?? null,
    summary: shown
      ? {
          // Validated again: stored JSON from an older shape must not reach the client.
          result: prSummarySchema.parse(shown.result),
          headSha: shown.headSha,
          isStale: shown.headSha !== pull.headSha,
          provider: shown.provider,
          model: shown.model,
          omittedFiles: shown.omittedFiles,
          generatedAt: shown.generatedAt?.toISOString(),
        }
      : null,
  });
}

export function createAiSummaryService(db: Database) {
  const unitOfWork = createUnitOfWork(db);
  const notFound = () => new NotFoundError('Pull request not found');

  return {
    async get(projectId: string, number: number): Promise<PrSummaryView> {
      const pull = await createPullsRepository(db).findByNumber(projectId, number);
      if (!pull) throw notFound();
      return toView(db, pull);
    },

    async regenerate(projectId: string, number: number): Promise<PrSummaryView> {
      return unitOfWork(async (tx) => {
        // Locked, so the head cannot move between reading it and queueing for it.
        const pull = await createPullsRepository(tx).lockByNumber(projectId, number);
        if (!pull) throw notFound();
        if (pull.status !== 'open') throw new ConflictError('The pull request is not open');
        if (!(await queuePrSummary(tx, pull.id, pull.headSha, { force: true }))) {
          throw new ConflictError('A summary is already being written');
        }
        return toView(tx, pull);
      });
    },
  };
}

export type AiSummaryService = ReturnType<typeof createAiSummaryService>;
