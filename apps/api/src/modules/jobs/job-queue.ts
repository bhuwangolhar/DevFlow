import type { Transaction } from '../../common/unit-of-work';
import type { Database } from '../../db/client';
import { backoffMs } from './backoff';
import { PermanentJobError, type JobDefinition } from './job-definition';
import { createJobsRepository, type JobRow, type Lease } from './jobs.repository';

const MAX_ERROR_LENGTH = 500;

/**
 * Takes a transaction, so the job exists exactly when the change that caused it does
 * (transactional outbox). The payload should hold ids, not copies of data.
 */
export function enqueue<T>(
  tx: Transaction,
  definition: JobDefinition<T>,
  payload: T,
  { delayMs = 0 }: { delayMs?: number } = {},
): Promise<string> {
  return createJobsRepository(tx).insert({
    type: definition.type,
    // Fails the business transaction now, rather than the worker later.
    payload: definition.schema.parse(payload),
    maxAttempts: definition.maxAttempts,
    delayMs,
  });
}

const leaseOf = (job: JobRow, workerId: string): Lease => ({
  id: job.id,
  workerId,
  attempts: job.attempts,
});

const describe = (error: unknown): string =>
  (error instanceof Error ? `${error.name}: ${error.message}` : 'Unknown error').slice(
    0,
    MAX_ERROR_LENGTH,
  );

/** Runs inside the transaction that ends the job, so the two cannot disagree. */
export type GiveUp = (tx: Transaction, job: JobRow) => Promise<void>;

/** The worker's view of the queue. Delivery is at least once: handlers must be idempotent. */
export function createJobQueue(db: Database, workerId: string) {
  const repository = createJobsRepository(db);

  return {
    claim: (): Promise<JobRow | undefined> => repository.claim(workerId),

    /** False means the lease was lost: another worker now owns the job. */
    succeed: (job: JobRow): Promise<boolean> =>
      repository.finish(leaseOf(job, workerId), 'succeeded', null),

    /** `error` must already be safe to store: no query parameters or secrets. */
    fail(job: JobRow, error: unknown, onGiveUp?: GiveUp): Promise<boolean> {
      const lease = leaseOf(job, workerId);
      const message = describe(error);
      const permanent = error instanceof PermanentJobError;
      if (!permanent && job.attempts < job.maxAttempts) {
        return repository.requeue(lease, backoffMs(job.attempts), message);
      }
      return db.transaction(async (tx) => {
        const status = permanent ? 'failed' : 'dead';
        const ended = await createJobsRepository(tx).finish(lease, status, message);
        if (ended) await onGiveUp?.(tx, job);
        return ended;
      });
    },

    /** Returns how many jobs were taken back from workers that stopped. */
    reclaimStale(visibilityTimeoutMs: number, onGiveUp?: GiveUp): Promise<number> {
      return db.transaction(async (tx) => {
        const rows = await createJobsRepository(tx).reclaimStale(visibilityTimeoutMs);
        for (const job of rows) {
          if (job.status === 'dead') await onGiveUp?.(tx, job);
        }
        return rows.length;
      });
    },
  };
}

export type JobQueue = ReturnType<typeof createJobQueue>;
