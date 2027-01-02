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

/** The worker's view of the queue. Delivery is at least once: handlers must be idempotent. */
export function createJobQueue(db: Database, workerId: string) {
  const repository = createJobsRepository(db);

  return {
    claim: (): Promise<JobRow | undefined> => repository.claim(workerId),

    /** False means the lease was lost: another worker now owns the job. */
    succeed: (job: JobRow): Promise<boolean> =>
      repository.finish(leaseOf(job, workerId), 'succeeded', null),

    /** `error` must already be safe to store: no query parameters or secrets. */
    fail(job: JobRow, error: unknown): Promise<boolean> {
      const lease = leaseOf(job, workerId);
      const message = describe(error);
      if (error instanceof PermanentJobError) return repository.finish(lease, 'failed', message);
      if (job.attempts >= job.maxAttempts) return repository.finish(lease, 'dead', message);
      return repository.requeue(lease, backoffMs(job.attempts), message);
    },

    reclaimStale: (visibilityTimeoutMs: number): Promise<number> =>
      repository.reclaimStale(visibilityTimeoutMs),
  };
}

export type JobQueue = ReturnType<typeof createJobQueue>;
