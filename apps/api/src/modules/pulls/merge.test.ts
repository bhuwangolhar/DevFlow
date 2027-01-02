import { closingReferences, type Project, type Pull } from '@devflow/shared';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app';
import { createTestDatabase } from '../../test/database';
import { buildSilentLogger, buildTestEnv } from '../../test/helpers';
import { createTestUser } from '../../test/users';
import { FIXTURES } from './diff-fixtures';

const database = createTestDatabase();
beforeEach(() => database.reset());
afterAll(() => database.close());

async function setup(body = '') {
  const app = createApp({ env: buildTestEnv(), logger: buildSilentLogger(), db: database.db });
  const owner = await createTestUser(database.db, 'owner');
  const writer = await createTestUser(database.db, 'writer');
  const newProject = async (slug: string) =>
    (
      await request(app)
        .post('/api/v1/projects')
        .set('Authorization', owner.auth)
        .send({ name: slug, slug })
    ).body as Project;
  const project = await newProject('api');
  const other = await newProject('other');
  const send = (
    user: { auth: string },
    method: 'get' | 'post',
    path: string,
    payload?: object,
    projectId = project.id,
  ) => {
    const agent = request(app);
    return agent[method](`/api/v1/projects/${projectId}${path}`)
      .set('Authorization', user.auth)
      .send(payload);
  };
  await send(owner, 'post', '/members', { login: 'writer', role: 'contributor' });
  await send(owner, 'post', '/issues', { title: 'bug' }).expect(201);
  await send(owner, 'post', '/issues', { title: 'another bug' }).expect(201);
  await send(owner, 'post', '/issues', { title: 'theirs' }, other.id).expect(201);
  const pull = (
    await send(writer, 'post', '/pulls', {
      title: 'Fix',
      body,
      sourceBranch: 'fix',
      diff: FIXTURES.context,
    }).expect(201)
  ).body as Pull;
  const merge = (user = owner, expectedHeadSha = pull.headSha) =>
    send(user, 'post', '/pulls/3/merge', { expectedHeadSha });
  const closedIssues = async () => {
    const { rows } = await database.pool.query<{ title: string }>(
      'select title from issues where closed_at is not null order by title',
    );
    return rows.map((row) => row.title);
  };
  return { owner, writer, send, pull, merge, closedIssues };
}

describe('merging', () => {
  it('closes only the named issues of this project', async () => {
    const { merge, closedIssues, send, owner } = await setup(
      'FIXES #1, closes #99, resolves #3, see #2 and `fixes #2`',
    );
    const merged = (await merge().expect(200)).body as Pull;
    expect(merged).toMatchObject({ status: 'merged', mergedBy: { login: 'owner' } });
    await expect(closedIssues()).resolves.toEqual(['bug']);

    const events = (await send(owner, 'get', '/events?limit=2')).body as {
      items: { type: string; payload: { closedIssues?: number[] } }[];
    };
    expect(events.items.map((event) => event.type)).toEqual(['pr.merged', 'issue.moved']);
    expect(events.items[0]?.payload.closedIssues).toEqual([1]);
  });

  it('needs a maintainer, the current head and a ready pull request', async () => {
    const { merge, writer } = await setup();
    await merge(writer).expect(403);
    await merge(undefined, 'a'.repeat(40)).expect(409);
    await database.pool.query('update pull_requests set is_draft = true');
    await merge().expect(409);
  });

  it('merges only once', async () => {
    const { merge } = await setup('fixes #1');
    const results = await Promise.all([merge(), merge()]);
    expect(results.map((res) => res.status).sort()).toEqual([200, 409]);
  });

  it('never merges a head that a concurrent push replaced', async () => {
    const { merge, send, writer, pull } = await setup();
    const [merged, pushed] = await Promise.all([
      merge(),
      send(writer, 'post', '/pulls/3/revisions', { diff: FIXTURES.plain }),
    ]);
    const { rows } = await database.pool.query<{ status: string; head_sha: string }>(
      'select status, head_sha from pull_requests',
    );
    if (merged.status === 200) {
      expect(pushed.status).toBe(409);
      expect(rows[0]).toEqual({ status: 'merged', head_sha: pull.headSha });
    } else {
      expect([merged.status, pushed.status]).toEqual([409, 201]);
      expect(rows[0]?.status).toBe('open');
    }
  });

  it('closes nothing when the pull request is closed unmerged', async () => {
    const { send, writer, merge, closedIssues } = await setup('fixes #1');
    await send(writer, 'post', '/pulls/3/close').expect(200);
    await merge().expect(409);
    await expect(closedIssues()).resolves.toEqual([]);
  });
});

describe('closingReferences', () => {
  it.each([
    ['Fixes #1 and CLOSES #2.\nresolves\n#3', [1, 2, 3]],
    ['fixes #1, fixes #1', [1]],
    ['prefixes #1, fix #2, fixes owner/repo#3, fixes #4abc', []],
    ['```\nfixes #1\n```\n`closes #2`', []],
  ])('reads %j', (text, expected) => {
    expect(closingReferences(text)).toEqual(expected);
  });
});
