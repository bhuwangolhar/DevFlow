import type { Project, PrSummaryView, Pull } from '@devflow/shared';
import { parseDiff } from '@devflow/shared';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app';
import { createTestDatabase } from '../../test/database';
import { buildSilentLogger, buildTestEnv } from '../../test/helpers';
import { createTestUser } from '../../test/users';
import { buildPrSummaryPrompt, createAiService, createMockProvider, type LlmProvider } from '../ai';
import { createJobQueue } from '../jobs';
import { createPrSummaryHandler } from './ai-summary.job';
import { FIXTURES } from './diff-fixtures';

const database = createTestDatabase();
beforeEach(() => database.reset());
afterAll(() => database.close());

const diffFor = (path: string, line: string) =>
  `--- a/${path}\n+++ b/${path}\n@@ -1 +1 @@\n-old\n+${line}\n`;

async function setup() {
  const app = createApp({ env: buildTestEnv(), logger: buildSilentLogger(), db: database.db });
  const owner = await createTestUser(database.db, 'owner');
  const project = (
    await request(app)
      .post('/api/v1/projects')
      .set('Authorization', owner.auth)
      .send({ name: 'API', slug: 'api' })
  ).body as Project;
  const base = `/api/v1/projects/${project.id}`;
  const send = (method: 'get' | 'post', path: string, body?: object, auth = owner.auth) =>
    request(app)[method](`${base}${path}`).set('Authorization', auth).send(body);

  const open = async (diff = diffFor('src/a.ts', 'one')) =>
    (await send('post', '/pulls', { title: 'Change', sourceBranch: 'feat', diff }).expect(201))
      .body as Pull;
  const push = (diff: string) => send('post', '/pulls/1/revisions', { diff }).expect(201);
  const summary = async () =>
    (await send('get', '/pulls/1/ai-summary').expect(200)).body as PrSummaryView;
  const regenerate = () => send('post', '/pulls/1/ai-summary/regenerate');
  return { send, open, push, summary, regenerate };
}

/** Runs queued summary jobs the way the worker would, with a chosen provider. */
async function runJobs(provider: LlmProvider = createMockProvider(), dailyLimit = 20) {
  const handler = createPrSummaryHandler({
    db: database.db,
    ai: createAiService({ db: database.db, provider, dailyLimit }),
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

/** Skips the backoff between job retries. */
const makeDue = () => database.pool.query("update jobs set run_at = now() where status = 'queued'");

const runCount = async () => {
  const { rows } = await database.pool.query<{ n: number }>(
    'select count(*)::int as n from ai_runs',
  );
  return rows[0]?.n;
};

describe('AI summary', () => {
  it('is pending once a pull request opens, then ready', async () => {
    const { open, summary } = await setup();
    const pull = await open();
    expect(await summary()).toEqual({ status: 'pending', error: null, summary: null });

    await runJobs();
    const view = await summary();
    expect(view.status).toBe('ready');
    expect(view.summary).toMatchObject({
      headSha: pull.headSha,
      isStale: false,
      provider: 'mock',
      omittedFiles: 0,
    });
    expect(view.summary?.result.summary).toContain('src/a.ts');
  });

  it('keeps the old text, marked stale, until the new head is summarised', async () => {
    const { open, push, summary } = await setup();
    await open();
    await runJobs();
    await push(diffFor('src/b.ts', 'two'));

    const waiting = await summary();
    expect(waiting.status).toBe('pending');
    expect(waiting.summary).toMatchObject({ isStale: true });

    await runJobs();
    const fresh = await summary();
    expect(fresh.summary).toMatchObject({ isStale: false });
    expect(fresh.summary?.result.summary).toContain('src/b.ts');
  });

  it('reuses the cached summary when a head comes back', async () => {
    const { open, push, summary } = await setup();
    await open();
    await runJobs();
    await push(diffFor('src/b.ts', 'two'));
    await runJobs();
    await push(diffFor('src/a.ts', 'one'));

    expect(await summary()).toMatchObject({ status: 'ready', summary: { isStale: false } });
    await runJobs();
    expect(await runCount()).toBe(2);
  });

  it('writes it again only when asked, and only once per click', async () => {
    const { open, summary, regenerate } = await setup();
    await open();
    await runJobs();

    const accepted = await regenerate().expect(202);
    expect(accepted.body).toMatchObject({ status: 'pending' });
    await regenerate().expect(409);
    await runJobs();
    expect((await summary()).status).toBe('ready');
    expect(await runCount()).toBe(2);
  });

  it('keeps viewers from spending the allowance', async () => {
    const { send, open } = await setup();
    await open();
    const viewer = await createTestUser(database.db, 'viewer');
    await send('post', '/members', { login: 'viewer', role: 'viewer' }).expect(201);

    await send('get', '/pulls/1/ai-summary', undefined, viewer.auth).expect(200);
    await send('post', '/pulls/1/ai-summary/regenerate', undefined, viewer.auth).expect(403);
    await send('get', '/pulls/99/ai-summary').expect(404);
  });
});

describe('when the AI fails', () => {
  const broken = createMockProvider(() => {
    throw new Error('503 from the vendor');
  });

  it('never blocks the pull request, retries, then says so', async () => {
    const { send, open, summary } = await setup();
    await open();
    await runJobs(broken);
    expect((await summary()).status).toBe('pending');
    for (let i = 0; i < 2; i += 1) {
      await makeDue();
      await runJobs(broken);
    }

    expect(await summary()).toMatchObject({
      status: 'failed',
      error: 'The AI service could not be reached',
    });
    await send('get', '/pulls/1/mergeability').expect(200);
  });

  it('gives up at once on unusable output and on the daily limit', async () => {
    const { open, summary, regenerate } = await setup();
    await open();
    await runJobs(createMockProvider(() => 'approved'));
    expect(await summary()).toMatchObject({
      status: 'failed',
      error: 'The model gave an unusable answer',
    });

    await regenerate().expect(202);
    await runJobs(createMockProvider(), 1);
    expect((await summary()).error).toMatch(/daily AI limit/);
  });
});

describe('prompts from fixture diffs', () => {
  const prompt = (diff: string) =>
    buildPrSummaryPrompt({ title: 't', body: '', files: parseDiff(diff) });

  it.each(Object.entries(FIXTURES))('is deterministic for %s', (_name, diff) => {
    expect(prompt(diff)).toEqual(prompt(diff));
  });

  it('names skipped binaries and redacts secrets', () => {
    expect(prompt(FIXTURES.binary).user).toContain('Skipped: logo.png (binary)');
    const { user } = prompt(diffFor('.env', 'API_SECRET=abcdef123456'));
    expect(user).toContain('API_SECRET=[REDACTED]');
    expect(user).not.toContain('abcdef123456');
  });
});
