import type { Issue, Label, Project } from '@devflow/shared';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app';
import { createTestDatabase } from '../../test/database';
import { buildSilentLogger, buildTestEnv } from '../../test/helpers';
import { createTestUser } from '../../test/users';

const database = createTestDatabase();
beforeEach(() => database.reset());
afterAll(() => database.close());

interface Page {
  items: Issue[];
  nextCursor: string | null;
}

async function setup() {
  const app = createApp({ env: buildTestEnv(), logger: buildSilentLogger(), db: database.db });
  const owner = await createTestUser(database.db, 'owner');
  const outsider = await createTestUser(database.db, 'outsider');
  const newProject = async (auth: string, slug: string) =>
    (
      await request(app)
        .post('/api/v1/projects')
        .set('Authorization', auth)
        .send({ name: slug, slug })
        .expect(201)
    ).body as Project;
  const project = await newProject(owner.auth, 'api');
  const base = `/api/v1/projects/${project.id}`;
  const send = (
    method: 'get' | 'post' | 'patch' | 'delete',
    path: string,
    body?: object,
    auth = owner.auth,
  ) => request(app)[method](`${base}${path}`).set('Authorization', auth).send(body);
  const create = async (title: string, extra: object = {}) =>
    (await send('post', '/issues', { title, ...extra }).expect(201)).body as Issue;
  const list = async (query = '') =>
    (await send('get', `/issues${query}`).expect(200)).body as Page;
  const states = async () => {
    const { rows } = await database.pool.query<{ id: string; category: string }>(
      'select id, category from workflow_states where project_id = $1 order by position',
      [project.id],
    );
    return Object.fromEntries(rows.map((row) => [row.category, row.id]));
  };
  return { app, owner, outsider, project, newProject, send, create, list, states };
}

describe('numbering', () => {
  it('gives 20 parallel creates unique numbers and ranks', async () => {
    const { create } = await setup();
    const issues = await Promise.all(
      Array.from({ length: 20 }, (_, i) => create(`Issue ${String(i)}`)),
    );
    expect(issues.map((issue) => issue.number).sort((a, b) => a - b)).toEqual(
      Array.from({ length: 20 }, (_, i) => i + 1),
    );
    expect(new Set(issues.map((issue) => issue.boardRank)).size).toBe(20);
  });

  it('does not use up a number when creation fails', async () => {
    const { send, create, outsider } = await setup();
    await send('post', '/issues', { title: 'x', assigneeId: outsider.id }).expect(422);
    expect((await create('ok')).number).toBe(1);
  });
});

describe('create and update', () => {
  it('applies defaults', async () => {
    const { create, owner } = await setup();
    const issue = await create('First');
    expect(issue).toMatchObject({
      priority: 'medium',
      state: { category: 'todo' },
      assignee: null,
      labels: [],
      closedAt: null,
      reporter: { id: owner.id },
    });
  });

  it('closes in a done state and reopens outside it', async () => {
    const { create, send, states } = await setup();
    await create('x');
    const ids = await states();

    const done = (await send('patch', '/issues/1', { stateId: ids.done }).expect(200))
      .body as Issue;
    expect(done.closedAt).not.toBeNull();
    await send('patch', '/issues/1', { stateId: ids.in_progress }).expect(422);
    const open = (await send('patch', '/issues/1', { stateId: ids.todo }).expect(200))
      .body as Issue;
    expect(open.closedAt).toBeNull();
  });

  it('replaces labels and advances updatedAt', async () => {
    const { create, send } = await setup();
    const label = (await send('post', '/labels', { name: 'bug', color: '#D73A4A' }).expect(201))
      .body as Label;
    expect(label.color).toBe('#d73a4a');
    const before = await create('x');

    const after = (await send('patch', '/issues/1', { labelIds: [label.id] }).expect(200))
      .body as Issue;
    expect(after.labels).toEqual([label]);
    expect(after.updatedAt > before.updatedAt).toBe(true);
  });

  it('rejects states, labels and assignees from elsewhere', async () => {
    const { create, send, outsider, newProject } = await setup();
    await create('x');
    const theirs = await newProject(outsider.auth, 'theirs');
    const { rows } = await database.pool.query<{ id: string }>(
      'select id from workflow_states where project_id = $1 limit 1',
      [theirs.id],
    );

    await send('patch', '/issues/1', { stateId: rows[0]?.id }).expect(422);
    await send('patch', '/issues/1', { assigneeId: outsider.id }).expect(422);
    await send('patch', '/issues/1', {
      labelIds: ['00000000-0000-4000-8000-000000000000'],
    }).expect(422);
  });

  it('unassigns automatically when the member is removed', async () => {
    const { create, send, outsider } = await setup();
    await send('post', '/members', { login: 'outsider', role: 'viewer' }).expect(201);
    expect((await create('x', { assigneeId: outsider.id })).assignee?.id).toBe(outsider.id);

    await send('delete', `/members/${outsider.id}`).expect(204);
    const issue = (await send('get', '/issues/1').expect(200)).body as Issue;
    expect(issue.assignee).toBeNull();
  });
});

describe('access', () => {
  it('returns 404 to non-members and 403 to viewers who write', async () => {
    const { create, send, outsider } = await setup();
    await create('secret');
    await send('get', '/issues/1', undefined, outsider.auth).expect(404);
    await send('get', '/issues', undefined, outsider.auth).expect(404);

    await send('post', '/members', { login: 'outsider', role: 'viewer' }).expect(201);
    await send('get', '/issues/1', undefined, outsider.auth).expect(200);
    await send('post', '/issues', { title: 'no' }, outsider.auth).expect(403);
    await send('patch', '/issues/1', { title: 'no' }, outsider.auth).expect(403);
    await send('post', '/labels', { name: 'n', color: '#000000' }, outsider.auth).expect(403);
  });

  it('answers 404 and 400 for bad numbers', async () => {
    const { send } = await setup();
    await send('get', '/issues/99').expect(404);
    await send('get', '/issues/abc').expect(400);
  });
});

describe('labels', () => {
  it('answers 409 for a duplicate name on create and rename', async () => {
    const { send } = await setup();
    await send('post', '/labels', { name: 'bug', color: '#000000' }).expect(201);
    const second = (await send('post', '/labels', { name: 'docs', color: '#000000' }))
      .body as Label;
    await send('post', '/labels', { name: 'bug', color: '#000000' }).expect(409);
    await send('patch', `/labels/${second.id}`, { name: 'bug' }).expect(409);
    await send('delete', `/labels/${second.id}`).expect(204);
  });
});

describe('listing', () => {
  it('pages newest first without gaps, even within one millisecond', async () => {
    const { create, list } = await setup();
    for (let i = 1; i <= 5; i += 1) await create(`Issue ${String(i)}`);
    await database.pool.query(
      "update issues set created_at = timestamptz '2026-01-01' + number * interval '1 microsecond'",
    );

    const seen: number[] = [];
    let cursor = '';
    do {
      const page = await list(`?limit=2${cursor}`);
      seen.push(...page.items.map((issue) => issue.number));
      cursor = page.nextCursor ? `&cursor=${page.nextCursor}` : '';
    } while (cursor);
    expect(seen).toEqual([5, 4, 3, 2, 1]);
  });

  it('filters by state, label, assignee and search text', async () => {
    const { create, list, send, states, owner } = await setup();
    const label = (await send('post', '/labels', { name: 'bug', color: '#000000' })).body as Label;
    await create('Login button broken', { labelIds: [label.id] });
    await create('Write docs', { body: 'How logging in works', assigneeId: owner.id });
    await send('patch', '/issues/2', { stateId: (await states()).done }).expect(200);

    const numbers = async (query: string) => (await list(query)).items.map((issue) => issue.number);
    await expect(numbers(`?label=${label.id}`)).resolves.toEqual([1]);
    await expect(numbers(`?assignee=${owner.id}`)).resolves.toEqual([2]);
    await expect(numbers('?assignee=none')).resolves.toEqual([1]);
    await expect(numbers(`?state=${(await states()).done ?? ''}`)).resolves.toEqual([2]);
    await expect(numbers('?q=buttons')).resolves.toEqual([1]);
    await expect(numbers('?q=login%20-docs')).resolves.toEqual([1]);
  });

  it('treats hostile search text as text and rejects a bad cursor', async () => {
    const { create, list, send } = await setup();
    await create('x');
    const page = await list(`?q=${encodeURIComponent("'; drop table issues; --")}`);
    expect(page.items).toEqual([]);
    await send('get', '/issues?cursor=garbage').expect(400);
  });
});

describe('database guarantees', () => {
  it('sorts board ranks by byte order', async () => {
    const { rows } = await database.pool.query(
      "select collation_name from information_schema.columns where table_name = 'issues' and column_name = 'board_rank'",
    );
    expect(rows).toEqual([{ collation_name: 'C' }]);
  });

  it('can delete a project that has issues', async () => {
    const { create, project } = await setup();
    await create('x');
    await database.pool.query('delete from projects where id = $1', [project.id]);
  });
});
