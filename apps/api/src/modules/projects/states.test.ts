import type { Project, WorkflowState } from '@devflow/shared';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app';
import { createTestDatabase } from '../../test/database';
import { buildSilentLogger, buildTestEnv } from '../../test/helpers';
import { createTestUser } from '../../test/users';

const database = createTestDatabase();
beforeEach(() => database.reset());
afterAll(() => database.close());

async function setup() {
  const app = createApp({ env: buildTestEnv(), logger: buildSilentLogger(), db: database.db });
  const owner = await createTestUser(database.db, 'owner');
  const member = await createTestUser(database.db, 'member');
  const project = (
    await request(app)
      .post('/api/v1/projects')
      .set('Authorization', owner.auth)
      .send({ name: 'API', slug: 'api' })
  ).body as Project;
  const base = `/api/v1/projects/${project.id}`;
  const send = (
    method: 'get' | 'post' | 'patch' | 'delete',
    path: string,
    body?: object,
    auth = owner.auth,
  ) => request(app)[method](`${base}${path}`).set('Authorization', auth).send(body);
  const states = async () =>
    ((await send('get', '/states')).body as { items: WorkflowState[] }).items;
  const create = async (name: string, category = 'in_progress') =>
    (await send('post', '/states', { name, category }).expect(201)).body as WorkflowState;
  return { send, states, create, member };
}

describe('workflow states', () => {
  it('appends, renames and reorders', async () => {
    const { send, states, create } = await setup();
    const review = await create('Review');
    await send('patch', `/states/${review.id}`, { name: 'In review', position: 1 }).expect(200);
    expect((await states()).map((state) => state.name)).toEqual([
      'To do',
      'In review',
      'In progress',
      'Done',
    ]);
  });

  it('rejects duplicate names and an eleventh state', async () => {
    const { send, states, create } = await setup();
    await send('post', '/states', { name: 'Done', category: 'done' }).expect(409);
    const first = (await states())[0];
    await send('patch', `/states/${first?.id ?? ''}`, { name: 'Done' }).expect(409);
    for (let i = 0; i < 7; i += 1) await create(`S${String(i)}`);
    await send('post', '/states', { name: 'Too many', category: 'todo' }).expect(422);
  });

  it('deletes only empty states and keeps one per category', async () => {
    const { send, states, create } = await setup();
    const extra = await create('Review');
    await send('post', '/issues', { title: 'x' }).expect(201);
    await send('post', '/issues/1/move', { stateId: extra.id }).expect(200);
    await send('delete', `/states/${extra.id}`).expect(409);

    const [todo] = await states();
    await send('post', '/issues/1/move', { stateId: todo?.id }).expect(200);
    await send('delete', `/states/${extra.id}`).expect(204);
    await send('delete', `/states/${todo?.id ?? ''}`).expect(422);
  });

  it('is maintainer-only to change', async () => {
    const { send, member } = await setup();
    await send('post', '/members', { login: 'member', role: 'contributor' }).expect(201);
    await send('get', '/states', undefined, member.auth).expect(200);
    await send('post', '/states', { name: 'x', category: 'todo' }, member.auth).expect(403);
  });
});
