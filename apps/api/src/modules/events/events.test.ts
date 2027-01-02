import type { ActivityEvent, Project } from '@devflow/shared';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app';
import { createUnitOfWork } from '../../common/unit-of-work';
import { createTestDatabase } from '../../test/database';
import { buildSilentLogger, buildTestEnv } from '../../test/helpers';
import { createTestUser } from '../../test/users';
import { recordEvent } from './record-event';

const database = createTestDatabase();
const unitOfWork = createUnitOfWork(database.db);
beforeEach(() => database.reset());
afterAll(() => database.close());

interface Page {
  items: ActivityEvent[];
  nextCursor: number | null;
}

async function setup() {
  const app = createApp({ env: buildTestEnv(), logger: buildSilentLogger(), db: database.db });
  const owner = await createTestUser(database.db, 'owner');
  const outsider = await createTestUser(database.db, 'outsider');
  const project = (
    await request(app)
      .post('/api/v1/projects')
      .set('Authorization', owner.auth)
      .send({ name: 'API', slug: 'api' })
  ).body as Project;
  const base = `/api/v1/projects/${project.id}`;
  const send = (method: 'get' | 'post' | 'patch', path: string, body?: object, auth = owner.auth) =>
    request(app)[method](`${base}${path}`).set('Authorization', auth).send(body);
  const timeline = async (query = '') =>
    (await send('get', `/events${query}`).expect(200)).body as Page;
  const types = async () => (await timeline()).items.map((event) => event.type).reverse();
  const event = (entityId: string) => ({
    type: 'issue.created' as const,
    projectId: project.id,
    actorId: owner.id,
    entityId,
    payload: { number: 1, title: 'x' },
  });
  return { owner, outsider, project, send, timeline, types, event };
}

const ENTITY = '00000000-0000-4000-8000-000000000001';

describe('what is recorded', () => {
  it('writes one event per action, with a snapshot and no text', async () => {
    const { send, timeline, types } = await setup();
    await send('post', '/issues', { title: 'Bug', body: 'secret body' }).expect(201);
    await send('patch', '/issues/1', { priority: 'high' }).expect(200);
    await send('post', '/issues/1/comments', { body: 'secret comment' }).expect(201);
    const states = (await send('get', '/states')).body as { items: { id: string }[] };
    await send('post', '/issues/1/move', { stateId: states.items[2]?.id }).expect(200);

    await expect(types()).resolves.toEqual([
      'issue.created',
      'issue.updated',
      'issue.commented',
      'issue.moved',
    ]);
    const { items } = await timeline();
    expect(items[0]).toMatchObject({
      actor: { login: 'owner' },
      payload: { number: 1, title: 'Bug', from: 'To do', to: 'Done' },
    });
    expect(items[2]?.payload).toMatchObject({ fields: ['priority'] });
    const { rows } = await database.pool.query('select payload::text as p from events');
    expect(JSON.stringify(rows)).not.toContain('secret');
  });

  it('records nothing for a no-op or a refused request', async () => {
    const { send, types, outsider } = await setup();
    await send('post', '/issues', { title: 'Bug' }).expect(201);
    await send('patch', '/issues/1', { title: 'Bug', labelIds: [] }).expect(200);
    await send('patch', '/issues/1', { assigneeId: outsider.id }).expect(422);
    await expect(types()).resolves.toEqual(['issue.created']);
  });
});

describe('atomicity', () => {
  it('leaves no event when the transaction rolls back', async () => {
    const { event } = await setup();
    await expect(
      unitOfWork(async (tx) => {
        await recordEvent(tx, event(ENTITY));
        throw new Error('later step failed');
      }),
    ).rejects.toThrow('later step failed');
    const { rows } = await database.pool.query('select count(*)::int as n from events');
    expect(rows).toEqual([{ n: 0 }]);
  });

  it('leaves no issue, and uses no number, when the event cannot be written', async () => {
    const { send } = await setup();
    await database.pool.query(
      "alter table events add constraint ck_test_fail check (type <> 'issue.created') not valid",
    );
    try {
      await send('post', '/issues', { title: 'x' }).expect(500);
    } finally {
      await database.pool.query('alter table events drop constraint ck_test_fail');
    }
    const { rows } = await database.pool.query(`
      select (select count(*)::int from issues) as issues,
             (select last_number from project_counters) as last_number`);
    expect(rows).toEqual([{ issues: 0, last_number: 0 }]);
  });

  it('makes a second writer wait, so ids are committed in order', async () => {
    const { event } = await setup();
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => (release = resolve));
    let written: () => void = () => undefined;
    const firstWritten = new Promise<void>((resolve) => (written = resolve));

    const first = unitOfWork(async (tx) => {
      const id = await recordEvent(tx, event(ENTITY));
      written();
      await held;
      return id;
    });
    await firstWritten;
    let secondDone = false;
    const second = unitOfWork((tx) => recordEvent(tx, event(ENTITY))).then((id) => {
      secondDone = true;
      return id;
    });
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(secondDone).toBe(false);

    release();
    expect(await second).toBeGreaterThan(await first);
  });

  it('refuses to change history', async () => {
    const { send } = await setup();
    await send('post', '/issues', { title: 'x' }).expect(201);
    await expect(database.pool.query("update events set type = 'x'")).rejects.toThrow(
      /append-only/,
    );
  });
});

describe('timeline', () => {
  it('pages newest first and is hidden from non-members', async () => {
    const { send, timeline, outsider } = await setup();
    for (const title of ['a', 'b', 'c']) await send('post', '/issues', { title }).expect(201);

    const first = await timeline('?limit=2');
    const rest = await timeline(`?limit=2&cursor=${String(first.nextCursor)}`);
    expect([...first.items, ...rest.items].map((item) => item.payload.title)).toEqual([
      'c',
      'b',
      'a',
    ]);
    expect(rest.nextCursor).toBeNull();
    await send('get', '/events', undefined, outsider.auth).expect(404);
  });
});
