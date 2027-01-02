import { setTimeout as sleep } from 'node:timers/promises';
import type { Logger } from 'pino';
import { toLogSafeError } from '../../common/errors/log-safe-error';
import type { JobHandler } from './job-handler';
import type { GiveUp, JobQueue } from './job-queue';
import type { JobRow } from './jobs.repository';

export interface WorkerOptions {
  queue: JobQueue;
  handlers: readonly JobHandler[];
  logger: Logger;
  concurrency?: number;
  /** Wait between looks at an empty queue. */
  pollMs?: number;
  /** Must stay below the shutdown timeout, so a stopping worker can finish its jobs. */
  jobTimeoutMs?: number;
  /** Must be well above jobTimeoutMs, so a live job is never reclaimed. */
  visibilityTimeoutMs?: number;
  reclaimEveryMs?: number;
}

export function createWorker({
  queue,
  handlers,
  logger,
  concurrency = 2,
  pollMs = 1000,
  jobTimeoutMs = 20_000,
  visibilityTimeoutMs = 120_000,
  reclaimEveryMs = 30_000,
}: WorkerOptions) {
  const byType = new Map(handlers.map((handler) => [handler.type, handler]));
  const stopping = new AbortController();
  let loops: Promise<unknown>[] = [];

  // Waking from sleep early is how stop() stays fast.
  const pause = (ms: number) =>
    sleep(ms, undefined, { signal: stopping.signal }).catch(() => undefined);

  async function runWithTimeout(handler: JobHandler, job: JobRow): Promise<void> {
    const signal = AbortSignal.timeout(jobTimeoutMs);
    let onAbort: () => void = () => undefined;
    const timedOut = new Promise<never>((_resolve, reject) => {
      onAbort = () => reject(new Error(`Timed out after ${String(jobTimeoutMs)} ms`));
      signal.addEventListener('abort', onAbort, { once: true });
    });
    try {
      await Promise.race([
        handler.run(job.payload, { jobId: job.id, attempt: job.attempts, signal }),
        timedOut,
      ]);
    } finally {
      signal.removeEventListener('abort', onAbort);
    }
  }

  /**
   * A failing hook is rolled back to a savepoint and logged. Letting it abort the outer
   * transaction would leave the job running, to be reclaimed and fail the same way again.
   */
  const giveUp: GiveUp = async (tx, job) => {
    const hook = byType.get(job.type)?.onGiveUp;
    if (!hook) return;
    try {
      await tx.transaction((inner) => hook(inner, job.payload));
    } catch (error) {
      logger.error({ jobId: job.id, err: toLogSafeError(error) }, 'Give-up hook failed');
    }
  };

  async function process(job: JobRow): Promise<void> {
    const log = logger.child({ jobId: job.id, jobType: job.type, attempt: job.attempts });
    let failure: unknown;
    try {
      const handler = byType.get(job.type);
      // Retryable: during a deploy, a newer instance may have enqueued a type we lack.
      if (!handler) throw new Error(`No handler for job type ${job.type}`);
      await runWithTimeout(handler, job);
    } catch (error) {
      failure = toLogSafeError(error);
    }

    const recorded =
      failure === undefined ? await queue.succeed(job) : await queue.fail(job, failure, giveUp);
    if (failure === undefined) log.info('Job succeeded');
    else log.warn({ err: failure }, 'Job failed');
    if (!recorded) log.warn('Job lease was lost, outcome discarded');
  }

  /** One slot: one job at a time. */
  async function slot(): Promise<void> {
    while (!stopping.signal.aborted) {
      try {
        const job = await queue.claim();
        if (job) await process(job);
        else await pause(pollMs);
      } catch (error) {
        // Database trouble: keep the worker alive. A stranded job is reclaimed later.
        logger.error({ err: toLogSafeError(error) }, 'Worker loop error');
        await pause(Math.max(pollMs, 1000));
      }
    }
  }

  async function reclaimer(): Promise<void> {
    while (!stopping.signal.aborted) {
      try {
        const count = await queue.reclaimStale(visibilityTimeoutMs, giveUp);
        if (count > 0) logger.warn({ count }, 'Reclaimed stale jobs');
      } catch (error) {
        logger.error({ err: toLogSafeError(error) }, 'Stale job reclaim failed');
      }
      await pause(reclaimEveryMs);
    }
  }

  return {
    start(): void {
      if (loops.length > 0) return;
      loops = [reclaimer(), ...Array.from({ length: concurrency }, () => slot())];
      logger.info({ concurrency, pollMs }, 'Worker started');
    },

    /** Stops claiming and resolves once the jobs in progress have finished. */
    async stop(): Promise<void> {
      stopping.abort();
      await Promise.all(loops);
      logger.info('Worker stopped');
    },
  };
}

export type Worker = ReturnType<typeof createWorker>;
