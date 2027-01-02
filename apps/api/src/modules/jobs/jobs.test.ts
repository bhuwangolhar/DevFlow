import { sql } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createUnitOfWork } from '../../common/unit-of-work';
import { createTestDatabase } from '../../test/database';
import { backoffMs } from './backoff';
import { defineJob, PermanentJobError } from './job-definition';
import { createJobQueue, enqueue } from './job-queue';

// 20 connections, so 20 claims really run at the same time.
const database = createTestDatabase({ max: 20 });
const unitOfWork = createUnitOfWork(database.db);
const job = defineJob({ type: 'test.echo', schema: z.object({ n: z.number() }), maxAttempts: 3 });

beforeEach(() => database.reset());
afterAll(() => database.close());

const add = (n = 1, options?: { delayMs?: number }) =>
  unitOfWork((tx) => enqueue(tx, job, { n }, options));
const queue = createJobQueue(database.db, 'worker-1');

async function row(id: string) {
  const { rows } = await database.pool.query<{
    status: string;
    attempts: number;
    last_error: string | null;
    delay: number;
    finished_at: Date | null;
    locked_by: string | null;
  }>('select *, extract(epoch from run_at - now())::float as delay from jobs where id = $1', [id]);
  const found = rows[0];
  if (!found) throw new Error('no such job');
  return found;
}

const makeDue = () => database.pool.query("update jobs set run_at = now() - interval '1 second'");
const abandon = () =>
  database.pool.query("update jobs set locked_at = now() - interval '10 minutes'");

async function claimOne() {
  const claimed = await queue.claim();
  if (!claimed) throw new Error('expected a job');
  return claimed;
}

describe('enqueue', () => {
  it('commits and rolls back with the business transaction', async () => {
    await expect(
      unitOfWork(async (tx) => {
        await enqueue(tx, job, { n: 1 });
        throw new Error('business rule failed');
      }),
    ).rejects.toThrow('business rule failed');
    await expect(queue.claim()).resolves.toBeUndefined();

    await add();
    await expect(queue.claim()).resolves.toMatchObject({ type: 'test.echo', payload: { n: 1 } });
  });

  it('rejects a payload that does not match the definition', async () => {
    await expect(add('one' as unknown as number)).rejects.toThrow();
  });
});

describe('claim', () => {
  const claimers = () =>
    Array.from({ length: 20 }, (_, i) => createJobQueue(database.db, `w${String(i)}`).claim());

  it('gives one job to exactly one of 20 workers', async () => {
    await add();
    const claimed = (await Promise.all(claimers())).filter(Boolean);
    expect(claimed).toHaveLength(1);
  });

  it('gives 20 jobs to 20 workers without duplicates', async () => {
    for (let i = 0; i < 20; i += 1) await add(i);
    const ids = (await Promise.all(claimers())).map((claimed) => claimed?.id);
    expect(new Set(ids.filter(Boolean)).size).toBe(20);
  });

  it('skips a locked row instead of waiting for it', async () => {
    const first = await add(1);
    const second = await add(2);
    await database.db.transaction(async (tx) => {
      await tx.execute(sql`select 1 from jobs where id = ${first} for update`);
      await expect(queue.claim()).resolves.toMatchObject({ id: second });
    });
  });

  it('ignores jobs that are not due', async () => {
    await add(1, { delayMs: 60_000 });
    await expect(queue.claim()).resolves.toBeUndefined();
  });
});

describe('outcomes', () => {
  it('marks success', async () => {
    const id = await add();
    await expect(queue.succeed(await claimOne())).resolves.toBe(true);
    await expect(row(id)).resolves.toMatchObject({ status: 'succeeded', locked_by: null });
  });

  it('retries with a delay, then gives up as dead', async () => {
    const id = await add();
    await queue.fail(await claimOne(), new Error('timeout'));
    const retried = await row(id);
    expect(retried).toMatchObject({ status: 'queued', attempts: 1 });
    expect(retried.delay).toBeGreaterThan(2);
    expect(retried.delay).toBeLessThanOrEqual(5);

    for (let attempt = 2; attempt <= 3; attempt += 1) {
      await makeDue();
      await queue.fail(await claimOne(), new Error('timeout'));
    }
    const dead = await row(id);
    expect(dead).toMatchObject({ status: 'dead', attempts: 3, last_error: 'Error: timeout' });
    expect(dead.finished_at).not.toBeNull();
  });

  it('does not retry a permanent failure', async () => {
    const id = await add();
    await queue.fail(await claimOne(), new PermanentJobError('bad input'));
    await expect(row(id)).resolves.toMatchObject({ status: 'failed', attempts: 1 });
  });
});

describe('stale locks', () => {
  it('re-queues an abandoned job and fences off the old worker', async () => {
    const id = await add();
    const stale = await claimOne();
    await expect(queue.reclaimStale(60_000)).resolves.toBe(0);

    await abandon();
    await expect(queue.reclaimStale(60_000)).resolves.toBe(1);
    // Even the same worker id cannot finish the newer attempt with the old lease.
    const current = await claimOne();
    await expect(queue.succeed(stale)).resolves.toBe(false);
    await expect(queue.succeed(current)).resolves.toBe(true);
    await expect(row(id)).resolves.toMatchObject({ status: 'succeeded', attempts: 2 });
  });

  it('marks an abandoned last attempt dead', async () => {
    const id = await add();
    await database.pool.query('update jobs set max_attempts = 1');
    await claimOne();
    await abandon();
    await queue.reclaimStale(60_000);
    await expect(row(id)).resolves.toMatchObject({ status: 'dead' });
  });
});

describe('backoff', () => {
  it('doubles from 5 seconds, jitters and is capped at an hour', () => {
    const low = () => 0;
    const high = () => 1;
    expect([1, 2, 3].map((n) => backoffMs(n, high))).toEqual([5000, 10_000, 20_000]);
    expect(backoffMs(3, low)).toBe(10_000);
    expect(backoffMs(30, high)).toBe(3_600_000);
  });
});
