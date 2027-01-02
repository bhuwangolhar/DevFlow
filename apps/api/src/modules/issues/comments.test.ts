import type { Comment, Project } from '@devflow/shared';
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
  items: Comment[];
  nextCursor: string | null;
}

async function setup() {
  const app = createApp({ env: buildTestEnv(), logger: buildSilentLogger(), db: database.db });
  const owner = await createTestUser(database.db, 'owner');
  const writer = await createTestUser(database.db, 'writer');
  const reader = await createTestUser(database.db, 'reader');
  const outsider = await createTestUser(database.db, 'outsider');
  const project = (
    await request(app)
      .post('/api/v1/projects')
      .set('Authorization', owner.auth)
      .send({ name: 'API', slug: 'api' })
  ).body as Project;
  const base = `/api/v1/projects/${project.id}`;
  const send = (
    user: { auth: string },
    method: 'get' | 'post' | 'patch' | 'delete',
    path: string,
    body?: object,
  ) => request(app)[method](`${base}${path}`).set('Authorization', user.auth).send(body);

  await send(owner, 'post', '/members', { login: 'writer', role: 'contributor' }).expect(201);
  await send(owner, 'post', '/members', { login: 'reader', role: 'viewer' }).expect(201);
  await send(owner, 'post', '/issues', { title: 'one' }).expect(201);
  await send(owner, 'post', '/issues', { title: 'two' }).expect(201);
  const comment = async (user: { auth: string }, body = 'Hello') =>
    (await send(user, 'post', '/issues/1/comments', { body }).expect(201)).body as Comment;
  return { send, comment, owner, writer, reader, outsider };
}

describe('comments', () => {
  it('lists oldest first in pages, without gaps', async () => {
    const { send, comment, reader, writer } = await setup();
    for (const body of ['a', 'b', 'c']) await comment(writer, body);

    const first = (await send(reader, 'get', '/issues/1/comments?limit=2').expect(200))
      .body as Page;
    const rest = (await send(reader, 'get', `/issues/1/comments?cursor=${first.nextCursor ?? ''}`))
      .body as Page;
    expect([...first.items, ...rest.items].map((item) => item.body)).toEqual(['a', 'b', 'c']);
    expect(rest.nextCursor).toBeNull();
  });

  it('lets only the author edit, and marks the edit', async () => {
    const { send, comment, owner, writer } = await setup();
    const { id, editedAt } = await comment(writer);
    expect(editedAt).toBeNull();
    const url = `/issues/1/comments/${id}`;

    await send(owner, 'patch', url, { body: 'not mine' }).expect(403);
    const edited = (await send(writer, 'patch', url, { body: 'fixed' }).expect(200))
      .body as Comment;
    expect(edited).toMatchObject({ body: 'fixed' });
    expect(edited.editedAt).not.toBeNull();
  });

  it('lets the author or a maintainer delete', async () => {
    const { send, comment, owner, writer } = await setup();
    const mine = await comment(writer);
    const theirs = await comment(owner);

    await send(writer, 'delete', `/issues/1/comments/${theirs.id}`).expect(403);
    await send(writer, 'delete', `/issues/1/comments/${mine.id}`).expect(204);
    const another = await comment(writer);
    await send(owner, 'delete', `/issues/1/comments/${another.id}`).expect(204);
  });

  it('keeps viewers read-only and outsiders out', async () => {
    const { send, reader, outsider } = await setup();
    await send(reader, 'post', '/issues/1/comments', { body: 'x' }).expect(403);
    await send(outsider, 'get', '/issues/1/comments').expect(404);
  });

  it('cannot reach a comment through another issue', async () => {
    const { send, comment, writer } = await setup();
    const { id } = await comment(writer);
    await send(writer, 'patch', `/issues/2/comments/${id}`, { body: 'x' }).expect(404);
    await send(writer, 'delete', `/issues/2/comments/${id}`).expect(404);
  });

  it('rejects a blank body and an unknown issue', async () => {
    const { send, writer } = await setup();
    await send(writer, 'post', '/issues/1/comments', { body: '   ' }).expect(400);
    await send(writer, 'post', '/issues/99/comments', { body: 'x' }).expect(404);
  });
});
