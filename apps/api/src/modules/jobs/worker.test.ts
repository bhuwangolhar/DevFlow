import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { createUnitOfWork } from '../../common/unit-of-work';
import { createTestDatabase } from '../../test/database';
import { buildSilentLogger } from '../../test/helpers';
import { defineJob, PermanentJobError } from './job-definition';
import { handleJob, type JobHandler } from './job-handler';
import { createJobQueue, enqueue } from './job-queue';
import { createWorker, type Worker, type WorkerOptions } from './worker';

const database = createTestDatabase({ max: 10 });
const unitOfWork = createUnitOfWork(database.db);
const job = defineJob({ type: 'test.work', schema: z.object({ n: z.number() }), maxAttempts: 3 });
const workers: Worker[] = [];

beforeEach(() => database.reset());
afterEach(async () => {
  await Promise.all(workers.splice(0).map((worker) => worker.stop()));
});
afterAll(() => database.close());

function start(handlers: JobHandler[], options: Partial<WorkerOptions> = {}, id = 'w1') {
  const worker = createWorker({
    queue: createJobQueue(database.db, id),
    handlers,
    logger: buildSilentLogger(),
    pollMs: 10,
    ...options,
  });
  worker.start();
  workers.push(worker);
  return worker;
}

const add = (n = 1) => unitOfWork((tx) => enqueue(tx, job, { n }));

async function statuses(): Promise<string[]> {
  const { rows } = await database.pool.query<{ status: string }>(
    'select status from jobs order by created_at',
  );
  return rows.map((row) => row.status);
}
const becomes = (expected: string[]) =>
  vi.waitFor(async () => expect(await statuses()).toEqual(expected), { timeout: 5000 });

/** A handler that waits until the test lets it go. */
function gate() {
  let open: () => void = () => undefined;
  const opened = new Promise<void>((resolve) => (open = resolve));
  const started: number[] = [];
  const handler = handleJob(job, async ({ n }) => {
    started.push(n);
    await opened;
  });
  return { handler, open, started };
}

describe('worker', () => {
  it('runs each of 30 jobs exactly once across two workers', async () => {
    for (let n = 0; n < 30; n += 1) await add(n);
    const seen: number[] = [];
    const handler = handleJob(job, ({ n }) => {
      seen.push(n);
      return Promise.resolve();
    });
    start([handler], {}, 'w1');
    start([handler], {}, 'w2');

    await becomes(Array<string>(30).fill('succeeded'));
    expect(new Set(seen).size).toBe(30);
    expect(seen).toHaveLength(30);
  });

  it.each([
    ['an ordinary error', () => new Error('flaky'), 'queued'],
    ['a permanent error', () => new PermanentJobError('no'), 'failed'],
  ])('handles %s', async (_name, error, status) => {
    await add();
    start([handleJob(job, () => Promise.reject(error()))]);
    await becomes([status]);
  });

  it('retries an unknown type and fails an invalid payload', async () => {
    await database.pool.query(`
      insert into jobs (type, payload, max_attempts)
      values ('from.the.future', '{}', 3), ('test.work', '{"n":"x"}', 3)`);
    start([handleJob(job, () => Promise.resolve())]);
    await vi.waitFor(async () => {
      const { rows } = await database.pool.query(
        'select type, status, attempts from jobs order by type',
      );
      expect(rows).toEqual([
        { type: 'from.the.future', status: 'queued', attempts: 1 },
        { type: 'test.work', status: 'failed', attempts: 1 },
      ]);
    });
  });

  it('gives up on a job that runs too long', async () => {
    await add();
    start([gate().handler], { jobTimeoutMs: 50 });
    await vi.waitFor(async () => {
      const { rows } = await database.pool.query('select last_error from jobs');
      expect(rows).toEqual([{ last_error: 'Error: Timed out after 50 ms' }]);
    });
  });

  it('respects its concurrency limit', async () => {
    for (let n = 0; n < 5; n += 1) await add(n);
    const { handler, open, started } = gate();
    start([handler], { concurrency: 2 });

    await vi.waitFor(() => expect(started).toHaveLength(2));
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(started).toHaveLength(2);
    open();
    await becomes(Array<string>(5).fill('succeeded'));
  });

  it('finishes the job in hand on stop and claims no more', async () => {
    await add(1);
    await add(2);
    const { handler, open, started } = gate();
    const worker = start([handler], { concurrency: 1 });
    await vi.waitFor(() => expect(started).toHaveLength(1));

    let stopped = false;
    const stopping = worker.stop().then(() => (stopped = true));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(stopped).toBe(false);
    open();
    await stopping;
    await expect(statuses()).resolves.toEqual(['succeeded', 'queued']);
  });
});

describe('crash recovery', () => {
  it('re-runs the job of a killed process', async () => {
    await add();
    const script = fileURLToPath(new URL('../../test/crash-worker.ts', import.meta.url));
    const child = spawn(process.execPath, ['--import', 'tsx', script], {
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    const [output] = (await once(child.stdout, 'data')) as [Buffer];
    expect(output.toString()).toContain('claimed');
    child.kill('SIGKILL');
    await once(child, 'exit');
    // No chance to clean up: the job is stranded as running.
    await expect(statuses()).resolves.toEqual(['running']);

    start([handleJob(job, () => Promise.resolve())], {
      visibilityTimeoutMs: 100,
      reclaimEveryMs: 50,
    });
    await becomes(['succeeded']);
    const { rows } = await database.pool.query('select attempts from jobs');
    expect(rows).toEqual([{ attempts: 2 }]);
  }, 20_000);
});
