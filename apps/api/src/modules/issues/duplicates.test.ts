import type { Duplicates, Project } from '@devflow/shared';
import { readFile } from 'node:fs/promises';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app';
import { createTestDatabase } from '../../test/database';
import { buildSilentLogger, buildTestEnv } from '../../test/helpers';
import { createTestUser } from '../../test/users';
import {
  cosineSimilarity,
  createAiService,
  createMockProvider,
  precisionRecall,
  type LlmProvider,
} from '../ai';
import { createJobQueue } from '../jobs';
import { createEmbeddingHandler } from './embeddings.job';
import { embeddingText } from './embeddings.text';

const database = createTestDatabase();
beforeEach(() => database.reset());
afterAll(() => database.close());

interface Pair {
  isDuplicate: boolean;
  a: { title: string; body: string };
  b: { title: string; body: string };
}
const pairs = JSON.parse(
  await readFile(new URL('../../../../../eval/duplicates.json', import.meta.url), 'utf8'),
) as Pair[];

async function setup() {
  const app = createApp({ env: buildTestEnv(), logger: buildSilentLogger(), db: database.db });
  const owner = await createTestUser(database.db, 'owner');
  const send = (method: 'get' | 'post' | 'patch', path: string, body?: object) =>
    request(app)[method](path).set('Authorization', owner.auth).send(body);
  const createProject = async (slug: string) => {
    const res = await send('post', '/api/v1/projects', { name: slug, slug }).expect(201);
    return `/api/v1/projects/${(res.body as Project).id}/issues`;
  };
  const issues = await createProject('api');
  const file = (issue: { title: string; body: string }, base = issues) =>
    send('post', base, issue).expect(201);
  const duplicatesOf = async (number: number) =>
    (await send('get', `${issues}/${String(number)}/duplicates`).expect(200)).body as Duplicates;
  return { app, owner, send, createProject, issues, file, duplicatesOf };
}

async function runJobs(provider: LlmProvider = createMockProvider(), embeddingLimit = 100) {
  const handler = createEmbeddingHandler({
    db: database.db,
    ai: createAiService({ db: database.db, provider, dailyLimit: 10, embeddingLimit }),
  });
  const queue = createJobQueue(database.db, 'test-worker');
  let job = await queue.claim();
  while (job) {
    try {
      await handler.run(job.payload, {
        jobId: job.id,
        attempt: job.attempts,
        signal: new AbortController().signal,
      });
      await queue.succeed(job);
    } catch (error) {
      await queue.fail(job, error);
    }
    job = await queue.claim();
  }
}

const runCount = async () => {
  const { rows } = await database.pool.query<{ n: number }>(
    'select count(*)::int as n from ai_runs',
  );
  return rows[0]?.n;
};

const pairOf = (index: number): Pair => {
  const pair = pairs[index];
  if (!pair) throw new Error('No such pair');
  return pair;
};

describe('duplicate detection', () => {
  it('returns the labelled duplicate first', async () => {
    const { file, duplicatesOf } = await setup();
    const target = pairOf(0);
    await file(target.a);
    for (const pair of pairs.slice(1, 8)) await file(pair.a);
    await file(target.b);
    expect(await duplicatesOf(9)).toEqual({ status: 'pending', items: [] });

    await runJobs();
    const { status, items } = await duplicatesOf(9);
    expect(status).toBe('ready');
    expect(items[0]).toMatchObject({ number: 1, title: target.a.title, isClosed: false });
    expect(items.map((item) => item.number)).not.toContain(9);
  });

  it('checks a draft, and never looks in another project', async () => {
    const { send, createProject, issues, file } = await setup();
    const other = await createProject('other');
    const { a, b } = pairOf(0);
    // Far more matches elsewhere than here: the index must not stop at the wrong project.
    for (let i = 0; i < 60; i += 1) await file(b, other);
    await file(a);
    await runJobs();

    const res = await send('post', `${issues}/duplicates`, b).expect(200);
    expect((res.body as Duplicates).items.map((item) => item.title)).toEqual([a.title]);
  });

  it('embeds again only when the title or body changes', async () => {
    const { send, issues, file } = await setup();
    await file(pairOf(0).a);
    await runJobs();
    await send('patch', `${issues}/1`, { priority: 'high' }).expect(200);
    await runJobs();
    expect(await runCount()).toBe(1);

    await send('patch', `${issues}/1`, { title: 'Something else entirely' }).expect(200);
    await runJobs();
    await database.pool.query("update jobs set status = 'queued'");
    await runJobs();
    expect(await runCount()).toBe(2);
  });

  it('stays out of the way when the AI is unavailable or over its limit', async () => {
    const { send, issues, file, duplicatesOf } = await setup();
    await file(pairOf(0).a);
    await runJobs(createMockProvider(), 0);
    const { rows } = await database.pool.query<{ status: string; last_error: string }>(
      "select status, last_error from jobs where type = 'issue.embed'",
    );
    expect(rows[0]).toMatchObject({ status: 'failed' });
    expect((await duplicatesOf(1)).status).toBe('pending');

    // The app's own limit is zero here, so the model cannot be asked.
    const closed = createApp({
      env: buildTestEnv({ AI_DAILY_EMBED_LIMIT: 0 }),
      logger: buildSilentLogger(),
      db: database.db,
    });
    const owner = await createTestUser(database.db, 'second');
    await send('post', `${issues.replace('/issues', '/members')}`, {
      login: 'second',
      role: 'contributor',
    }).expect(201);
    const res = await request(closed)
      .post(`${issues}/duplicates`)
      .set('Authorization', owner.auth)
      .send(pairOf(0).b)
      .expect(200);
    expect(res.body).toEqual({ status: 'unavailable', items: [] });
  });

  it('lets viewers read matches but not spend model calls', async () => {
    const { app, send, issues, file } = await setup();
    await file(pairOf(0).a);
    const viewer = await createTestUser(database.db, 'viewer');
    await send('post', `${issues.replace('/issues', '/members')}`, {
      login: 'viewer',
      role: 'viewer',
    }).expect(201);

    await request(app).get(`${issues}/1/duplicates`).set('Authorization', viewer.auth).expect(200);
    await request(app)
      .post(`${issues}/duplicates`)
      .set('Authorization', viewer.auth)
      .send(pairOf(0).b)
      .expect(403);
  });
});

describe('evaluation', () => {
  it('computes precision and recall', () => {
    const scored = [
      { similarity: 0.9, isDuplicate: true },
      { similarity: 0.6, isDuplicate: false },
      { similarity: 0.2, isDuplicate: true },
    ];
    expect(precisionRecall(scored, 0.5)).toMatchObject({ precision: 0.5, recall: 0.5 });
    expect(precisionRecall(scored, 0.95)).toMatchObject({ precision: 0, recall: 0, f1: 0 });
  });

  it('keeps the measured quality on the labelled pairs', async () => {
    const provider = createMockProvider();
    const scored = await Promise.all(
      pairs.map(async (pair) => {
        const { vectors } = await provider.embed([embeddingText(pair.a), embeddingText(pair.b)]);
        const [a = [], b = []] = vectors;
        return { similarity: cosineSimilarity(a, b), isDuplicate: pair.isDuplicate };
      }),
    );
    const { precision, recall } = precisionRecall(scored, 0.25);

    expect(pairs.length).toBeGreaterThanOrEqual(20);
    expect(precision).toBeGreaterThanOrEqual(0.75);
    expect(recall).toBeGreaterThanOrEqual(0.7);
  });
});
