import type { Project, Pull } from '@devflow/shared';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app';
import { createTestDatabase } from '../../test/database';
import { buildSilentLogger, buildTestEnv } from '../../test/helpers';
import { createTestUser } from '../../test/users';
import { FIXTURES } from './diff-fixtures';

const database = createTestDatabase({ max: 10 });
beforeEach(() => database.reset());
afterAll(() => database.close());

async function setup(rule: object) {
  const app = createApp({ env: buildTestEnv(), logger: buildSilentLogger(), db: database.db });
  const owner = await createTestUser(database.db, 'owner');
  const reviewer = await createTestUser(database.db, 'reviewer');
  const project = (
    await request(app)
      .post('/api/v1/projects')
      .set('Authorization', owner.auth)
      .send({ name: 'API', slug: 'api' })
  ).body as Project;
  const base = `/api/v1/projects/${project.id}`;
  const send = (auth: string, method: 'post' | 'put', path: string, body: object) =>
    request(app)[method](`${base}${path}`).set('Authorization', auth).send(body);
  await send(owner.auth, 'post', '/members', { login: 'reviewer', role: 'contributor' });
  await send(owner.auth, 'put', '/branch-protection', {
    rules: [{ branchPattern: 'main', ...rule }],
  }).expect(200);

  const open = async () =>
    (
      await send(owner.auth, 'post', '/pulls', {
        title: 'x',
        sourceBranch: 'x',
        diff: FIXTURES.context,
      }).expect(201)
    ).body as Pull;
  const review = (pull: Pull, state: string) =>
    send(reviewer.auth, 'post', `/pulls/${String(pull.number)}/reviews`, {
      state,
      body: 'notes',
      headSha: pull.headSha,
    });
  const merge = (pull: Pull) =>
    send(owner.auth, 'post', `/pulls/${String(pull.number)}/merge`, {
      expectedHeadSha: pull.headSha,
    });
  const push = (pull: Pull) =>
    send(owner.auth, 'post', `/pulls/${String(pull.number)}/revisions`, { diff: FIXTURES.plain });
  const token = (
    await request(app)
      .post('/api/v1/me/tokens')
      .set('Authorization', owner.auth)
      .send({ name: 'ci', scopes: ['checks:write'] })
  ).body as { token: string };
  const check = (pull: Pull, conclusion: string) =>
    send(`Bearer ${token.token}`, 'post', `/pulls/${String(pull.number)}/checks`, {
      headSha: pull.headSha,
      name: 'tests',
      status: 'completed',
      conclusion,
    });
  return { open, review, merge, push, check };
}

async function stored(number: number) {
  const { rows } = await database.pool.query<{ status: string; head_sha: string }>(
    'select status, head_sha from pull_requests where number = $1',
    [number],
  );
  return rows[0];
}

describe('gated merge', () => {
  it('lists every blocking reason, then merges once they are cleared', async () => {
    const { open, review, merge, check } = await setup({
      requiredApprovals: 1,
      requiredCheckNames: ['tests'],
    });
    const pull = await open();
    await check(pull, 'failure').expect(201);

    const blocked = await merge(pull).expect(409);
    expect(blocked.body).toMatchObject({
      error: {
        code: 'NOT_MERGEABLE',
        details: { reasons: [{ code: 'NEEDS_APPROVALS' }, { code: 'CHECK_FAILED' }] },
      },
    });

    await review(pull, 'approved').expect(201);
    await check(pull, 'success').expect(200);
    await merge(pull).expect(200);
  });
});

describe('races', () => {
  it('never merges a head nobody approved, under approve, push and merge', async () => {
    const { open, review, merge, push } = await setup({
      requiredApprovals: 1,
      dismissStaleReviews: true,
    });
    for (let round = 0; round < 8; round += 1) {
      const pull = await open();
      await review(pull, 'approved').expect(201);
      const [merged, pushed] = await Promise.all([
        merge(pull),
        push(pull),
        review(pull, 'approved'),
      ]);

      const row = await stored(pull.number);
      if (merged.status === 200) {
        expect(pushed.status).toBe(409);
        expect(row).toEqual({ status: 'merged', head_sha: pull.headSha });
      } else {
        expect([merged.status, pushed.status]).toEqual([409, 201]);
        expect(row?.status).toBe('open');
      }
    }
  });

  it('never merges past a change request that was accepted first', async () => {
    const { open, review, merge } = await setup({ blockOnChangesRequested: true });
    for (let round = 0; round < 8; round += 1) {
      const pull = await open();
      const [merged, objected] = await Promise.all([
        merge(pull),
        review(pull, 'changes_requested'),
      ]);
      // Whoever got the lock first wins; both succeeding would mean the objection was ignored.
      expect([merged.status, objected.status].sort()).toEqual(
        merged.status === 200 ? [200, 409] : [201, 409],
      );
    }
  });

  it('sees a result committed while the merge was waiting for the lock', async () => {
    const { open, merge, check } = await setup({ requiredCheckNames: ['tests'] });
    const pull = await open();
    await check(pull, 'success').expect(201);

    const holder = await database.pool.connect();
    try {
      await holder.query('begin');
      await holder.query('select 1 from pull_requests where id = $1 for update', [pull.id]);
      // then() starts the request now; it blocks on the row lock.
      const merging = merge(pull).then((res) => res);
      await new Promise((resolve) => setTimeout(resolve, 200));
      await holder.query("update check_runs set conclusion = 'failure'");
      await holder.query('commit');

      const res = await merging;
      expect(res.status).toBe(409);
    } finally {
      holder.release();
    }
  });
});
