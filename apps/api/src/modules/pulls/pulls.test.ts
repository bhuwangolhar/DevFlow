import type { Project, Pull, PullFile } from '@devflow/shared';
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

async function setup() {
  const app = createApp({ env: buildTestEnv(), logger: buildSilentLogger(), db: database.db });
  const owner = await createTestUser(database.db, 'owner');
  const writer = await createTestUser(database.db, 'writer');
  const other = await createTestUser(database.db, 'other');
  const project = (
    await request(app)
      .post('/api/v1/projects')
      .set('Authorization', owner.auth)
      .send({ name: 'API', slug: 'api' })
  ).body as Project;
  const base = `/api/v1/projects/${project.id}`;
  const send = (user: { auth: string }, method: 'get' | 'post', path: string, body?: object) =>
    request(app)[method](`${base}${path}`).set('Authorization', user.auth).send(body);
  await send(owner, 'post', '/members', { login: 'writer', role: 'contributor' }).expect(201);

  const input = { title: 'Add login', sourceBranch: 'feat/login', diff: FIXTURES.several };
  const open = async (extra: object = {}, user = writer) =>
    (await send(user, 'post', '/pulls', { ...input, ...extra }).expect(201)).body as Pull;
  return { app, owner, writer, other, send, open, input, base };
}

describe('opening a pull request', () => {
  it('stores files, stats and a generated head SHA', async () => {
    const { send, open, writer } = await setup();
    const pull = await open();
    expect(pull).toMatchObject({
      number: 1,
      targetBranch: 'main',
      status: 'open',
      stats: { files: 3, additions: 3, deletions: 2 },
    });
    expect(pull.headSha).toMatch(/^[0-9a-f]{40}$/);
    const files = (await send(writer, 'get', '/pulls/1/files')).body as { items: PullFile[] };
    expect(files.items.map((file) => file.path)).toEqual(['added.txt', 'gone.txt', 'notes.md']);
  });

  it('shares one number sequence with issues, also under concurrency', async () => {
    const { send, open, writer } = await setup();
    const numbers = await Promise.all(
      Array.from({ length: 10 }, async (_, i) =>
        i % 2
          ? (await open()).number
          : ((await send(writer, 'post', '/issues', { title: 'i' })).body as { number: number })
              .number,
      ),
    );
    expect(numbers.sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it('refuses a bad diff or equal branches without using a number', async () => {
    const { send, open, input, writer } = await setup();
    await send(writer, 'post', '/pulls', { ...input, diff: 'not a diff' }).expect(422);
    await send(writer, 'post', '/pulls', { ...input, sourceBranch: 'main' }).expect(422);
    expect((await open()).number).toBe(1);
  });

  it('accepts a diff over the normal body limit, but not for other routes', async () => {
    const { send, open, writer } = await setup();
    const big = `--- a/big\n+++ b/big\n@@ -0,0 +1,30000 @@\n${'+0123456789\n'.repeat(30_000)}`;
    await open({ diff: big });
    await send(writer, 'post', '/issues', { title: 'x', body: 'a'.repeat(150_000) }).expect(413);
    await send(writer, 'post', '/pulls', { title: 'x', diff: 'a'.repeat(3_000_000) }).expect(413);
  });
});

describe('revisions and drafts', () => {
  it('replaces the files and head SHA', async () => {
    const { send, open, writer } = await setup();
    const first = await open();
    const next = (
      await send(writer, 'post', '/pulls/1/revisions', { diff: FIXTURES.plain }).expect(201)
    ).body as Pull;
    expect(next.headSha).not.toBe(first.headSha);
    expect(next.stats.files).toBe(1);
    await send(writer, 'post', '/pulls/1/revisions', { diff: FIXTURES.plain }).expect(409);
  });

  it('allows only the author or a maintainer', async () => {
    const { send, open, owner, other } = await setup();
    await open({ isDraft: true }, owner);
    await send(owner, 'post', '/members', { login: 'other', role: 'contributor' }).expect(201);
    await send(other, 'post', '/pulls/1/ready').expect(403);
    await send(other, 'post', '/pulls/1/revisions', { diff: FIXTURES.plain }).expect(403);
    await send(owner, 'post', '/pulls/1/ready').expect(200);
    await send(owner, 'post', '/pulls/1/ready').expect(409);
  });
});

describe('reading', () => {
  it('pages newest first, records events and hides from non-members', async () => {
    const { send, open, writer, other } = await setup();
    for (const title of ['a', 'b', 'c']) await open({ title });
    const first = (await send(writer, 'get', '/pulls?limit=2&status=open')).body as {
      items: Pull[];
      nextCursor: string;
    };
    const rest = (await send(writer, 'get', `/pulls?limit=2&cursor=${first.nextCursor}`)).body as {
      items: Pull[];
    };
    expect([...first.items, ...rest.items].map((pull) => pull.title)).toEqual(['c', 'b', 'a']);
    const events = (await send(writer, 'get', '/events')).body as { items: { type: string }[] };
    expect(events.items.map((event) => event.type)).toEqual([
      'pr.opened',
      'pr.opened',
      'pr.opened',
    ]);
    await send(other, 'get', '/pulls').expect(404);
    await send(other, 'get', '/pulls/1/files').expect(404);
  });
});
