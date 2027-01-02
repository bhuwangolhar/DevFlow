import type { AdminJob, AdminJobList } from '@devflow/shared';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { createJobHandlers } from '../job-handlers';
import {
  createJobQueue,
  createWorker,
  defineJob,
  enqueue,
  handleJob,
  type JobHandler,
} from '../modules/jobs';
import { createSecurityFixtures, NO_SUCH_ID } from '../security/fixtures';
import { createTestDatabase } from '../test/database';
import { buildSilentLogger, buildTestEnv } from '../test/helpers';

const database = createTestDatabase();
beforeEach(() => database.reset());
afterAll(() => database.close());

const sample = defineJob({
  type: 'test.sample',
  schema: z.object({ n: z.number() }),
  maxAttempts: 1,
});

const add = (...numbers: number[]) =>
  database.db.transaction(async (tx) => {
    for (const n of numbers) await enqueue(tx, sample, { n });
  });

const rows = async () =>
  (
    await database.pool.query<{ status: string; n: number }>(
      "select status, (payload->>'n')::int as n from jobs order by n",
    )
  ).rows;

/** Runs a real worker until nothing is queued or running. */
async function drain(handlers: JobHandler[], options = {}) {
  const worker = createWorker({
    queue: createJobQueue(database.db, 'w'),
    handlers,
    logger: buildSilentLogger(),
    pollMs: 10,
    ...options,
  });
  worker.start();
  await vi.waitFor(async () => {
    const busy = (await rows()).filter((row) => ['queued', 'running'].includes(row.status));
    expect(busy).toHaveLength(0);
  });
  await worker.stop();
}

describe('poison jobs', () => {
  it('do not stop the jobs behind them', async () => {
    await add(1, 2, 3, 4);
    await drain(
      [
        handleJob(sample, ({ n }) =>
          n === 1 ? Promise.reject(new Error('always breaks')) : Promise.resolve(),
        ),
      ],
      { concurrency: 1 },
    );
    expect((await rows()).map((row) => row.status)).toEqual([
      'dead',
      'succeeded',
      'succeeded',
      'succeeded',
    ]);
  });

  it('tell their owner once when they give up', async () => {
    const onGiveUp = vi.fn(() => Promise.resolve());
    await add(1);
    await drain([handleJob(sample, () => Promise.reject(new Error('no')), { onGiveUp })]);
    expect(onGiveUp).toHaveBeenCalledExactlyOnceWith(expect.anything(), { n: 1 });
  });

  it('also when the worker died on the last attempt', async () => {
    const onGiveUp = vi.fn(() => Promise.resolve());
    await add(1);
    await createJobQueue(database.db, 'doomed').claim();
    await database.pool.query("update jobs set locked_at = now() - interval '1 hour'");
    await drain([handleJob(sample, () => Promise.resolve(), { onGiveUp })]);

    expect((await rows())[0]?.status).toBe('dead');
    expect(onGiveUp).toHaveBeenCalledTimes(1);
  });

  it('still end when the give-up hook itself fails', async () => {
    await add(1);
    await drain([
      handleJob(sample, () => Promise.reject(new Error('no')), {
        // A failed statement aborts a transaction, unless a savepoint contains it.
        onGiveUp: async (tx) => {
          await tx.execute('select * from no_such_table');
        },
      }),
    ]);
    expect((await rows())[0]?.status).toBe('dead');
  });
});

async function setup() {
  const fx = await createSecurityFixtures(database.db, { ADMIN_LOGINS: ['owner'] });
  const base = `/api/v1/projects/${fx.project.id}`;
  const post = (path: string, body: object = {}) =>
    fx.call('POST', `${base}${path}`, fx.owner.auth).send(body);
  const list = async (query = '') =>
    (await fx.call('GET', `/api/v1/admin/jobs${query}`, fx.owner.auth).expect(200))
      .body as AdminJobList;
  const retry = (id: string) => fx.call('POST', `/api/v1/admin/jobs/${id}/retry`, fx.owner.auth);
  return { fx, base, post, list, retry };
}

/** The real handlers, with every job made to give up the way a crashing one would. */
async function killAll(type: string) {
  const handler = createJobHandlers(buildTestEnv(), database.db).find((h) => h.type === type);
  const queue = createJobQueue(database.db, 'w');
  await database.pool.query('delete from jobs where type <> $1', [type]);
  await database.pool.query('update jobs set max_attempts = 1');
  let job = await queue.claim();
  while (job) {
    const { payload } = job;
    await queue.fail(job, new Error('crash'), async (tx) => {
      await handler?.onGiveUp?.(tx, payload);
    });
    job = await queue.claim();
  }
}

describe('nothing is left waiting for a dead job', () => {
  it('marks the webhook delivery dead, and a retry revives it', async () => {
    const { base, fx, post, list, retry } = await setup();
    const hook = await post('/webhooks', {
      url: 'https://hooks.example.com/x',
      eventTypes: ['issue.created'],
    }).expect(201);
    await post('/issues', { title: 'x' }).expect(201);
    await killAll('webhook.deliver');

    const log = async () =>
      (
        (
          await fx.call(
            'GET',
            `${base}/webhooks/${(hook.body as { id: string }).id}/deliveries`,
            fx.owner.auth,
          )
        ).body as { items: { status: string }[] }
      ).items;
    expect(await log()).toMatchObject([{ status: 'dead' }]);

    const [dead] = (await list('?status=dead')).items;
    await retry(dead?.id ?? '').expect(202);
    expect(await log()).toMatchObject([{ status: 'pending' }]);
  });

  it('marks the AI summary failed, and a retry revives it', async () => {
    const { base, fx, post, list, retry } = await setup();
    await post('/pulls', {
      title: 'x',
      sourceBranch: 'f',
      diff: '--- a/a.ts\n+++ b/a.ts\n@@ -1 +1 @@\n-a\n+b\n',
    }).expect(201);
    await killAll('ai.pr_summary');

    const summary = async () =>
      (await fx.call('GET', `${base}/pulls/1/ai-summary`, fx.owner.auth)).body as {
        status: string;
      };
    expect((await summary()).status).toBe('failed');
    const [dead] = (await list('?status=dead')).items;
    await retry(dead?.id ?? '').expect(202);
    expect((await summary()).status).toBe('pending');
  });
});

describe('admin jobs', () => {
  it('lists newest first in pages, with counts', async () => {
    const { list } = await setup();
    await add(1, 2, 3);
    await add(4, 5);

    const first = await list('?limit=2');
    expect(first.counts).toMatchObject({ queued: 5, dead: 0 });
    const seen = [...first.items];
    let cursor = first.nextCursor;
    while (cursor) {
      const page = await list(`?limit=2&cursor=${cursor}`);
      seen.push(...page.items);
      cursor = page.nextCursor;
    }
    // Jobs from one transaction share a timestamp: the id still keeps pages exact.
    expect(new Set(seen.map((job) => job.id)).size).toBe(5);
    expect(
      seen
        .slice(0, 2)
        .map((job) => (job.payload as { n: number }).n)
        .sort(),
    ).toEqual([4, 5]);
  });

  it('retries a finished failure once, keeping the attempt count', async () => {
    const { retry, list } = await setup();
    const owner = createJobHandlers(buildTestEnv(), database.db)[0];
    await database.pool.query(
      `insert into jobs (type, payload, status, attempts, max_attempts, last_error)
       values ($1, '{}', 'dead', 5, 5, 'boom')`,
      [owner?.type],
    );
    const [job] = (await list('?status=dead')).items as [AdminJob];

    const res = await retry(job.id).expect(202);
    expect(res.body).toMatchObject({
      status: 'queued',
      attempts: 5,
      maxAttempts: 8,
      lastError: null,
    });
    await retry(job.id).expect(409);
    await retry(NO_SUCH_ID).expect(409);
  });

  it('is only for listed logins', async () => {
    const { fx } = await setup();
    const viewer = await fx.member('viewer', 'viewer');
    await fx.call('GET', '/api/v1/admin/jobs', viewer.auth).expect(404);
    await fx.call('POST', `/api/v1/admin/jobs/${NO_SUCH_ID}/retry`, viewer.auth).expect(404);
    const status = await fx.call('GET', '/api/v1/admin/status', viewer.auth).expect(200);
    expect(status.body).toEqual({ isAdmin: false });
    const mine = await fx.call('GET', '/api/v1/admin/status', fx.owner.auth).expect(200);
    expect(mine.body).toEqual({ isAdmin: true });
  });
});
