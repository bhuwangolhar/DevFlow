import type { Check, ReportCheck } from '@devflow/shared';
import { NotFoundError, UnprocessableError } from '../../common/errors/app-error';
import { createUnitOfWork } from '../../common/unit-of-work';
import type { Database } from '../../db/client';
import { recordEvent } from '../events';
import { createChecksRepository, type CheckRow } from './checks.repository';
import { createPullsRepository } from './pulls.repository';
import type { Actor } from './pulls.service';

const MAX_CHECKS_PER_PULL = 200;

const toDto = (row: CheckRow): Check => ({
  id: row.id,
  headSha: row.headSha,
  name: row.name,
  status: row.status,
  conclusion: row.conclusion,
  summary: row.summary,
  detailsUrl: row.detailsUrl,
  updatedAt: row.updatedAt.toISOString(),
});

const notFound = () => new NotFoundError('Pull request not found');

export function createChecksService(db: Database) {
  const unitOfWork = createUnitOfWork(db);

  return {
    report(actor: Actor, tokenId: string, number: number, input: ReportCheck) {
      return unitOfWork(async (tx) => {
        // Locked, so a check cannot change while a merge is deciding (Step 25).
        const pull = await createPullsRepository(tx).lockByNumber(actor.projectId, number);
        if (!pull) throw notFound();
        const repository = createChecksRepository(tx);
        const previous = await repository.find(pull.id, input.headSha, input.name);
        if (!previous && (await repository.count(pull.id)) >= MAX_CHECKS_PER_PULL) {
          throw new UnprocessableError('This pull request has too many checks');
        }
        const row = await repository.upsert({
          ...input,
          pullRequestId: pull.id,
          createdByTokenId: tokenId,
        });

        // Only a new result is news: a retried request records nothing twice.
        if (row.conclusion && row.conclusion !== previous?.conclusion) {
          await recordEvent(tx, {
            type: 'check.completed',
            projectId: actor.projectId,
            actorId: actor.userId,
            entityId: row.id,
            payload: { number, title: pull.title, name: row.name, conclusion: row.conclusion },
          });
        }
        return { check: toDto(row), created: !previous };
      });
    },

    /** Checks for the current head only: older results say nothing about this code. */
    async list(projectId: string, number: number): Promise<Check[]> {
      const pull = await createPullsRepository(db).findByNumber(projectId, number);
      if (!pull) throw notFound();
      return (await createChecksRepository(db).listForHead(pull.id, pull.headSha)).map(toDto);
    },
  };
}

export type ChecksService = ReturnType<typeof createChecksService>;
