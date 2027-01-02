import type { Member, Project, ProjectRole } from '@devflow/shared';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app';
import { seedDatabase } from '../../db/seeds/seed-database';
import { createTestDatabase } from '../../test/database';
import { buildSilentLogger, buildTestEnv } from '../../test/helpers';
import { createTestUser, demoAuth } from '../../test/users';

const database = createTestDatabase();
beforeEach(() => database.reset());
afterAll(() => database.close());

const BASE = '/api/v1/projects';
const MISSING = '00000000-0000-4000-8000-000000000000';

async function setup() {
  // A new app per test gives each test a fresh rate limiter.
  const app = createApp({ env: buildTestEnv(), logger: buildSilentLogger(), db: database.db });
  const owner = await createTestUser(database.db, 'Owner');
  const other = await createTestUser(database.db, 'other');
  const create = (auth: string, body: object) =>
    request(app).post(BASE).set('Authorization', auth).send(body);
  const project = (await create(owner.auth, { name: 'API', slug: 'api' }).expect(201))
    .body as Project;
  const url = `${BASE}/${project.id}`;
  const addMember = (login: string, role: string, auth = owner.auth) =>
    request(app).post(`${url}/members`).set('Authorization', auth).send({ login, role });
  return { app, owner, other, project, url, create, addMember };
}

const code = (body: unknown) => (body as { error: { code: string } }).error.code;

describe('creating and listing', () => {
  it('makes the creator owner and prepares states and the counter', async () => {
    const { project } = await setup();
    expect(project).toMatchObject({ role: 'owner', defaultBranch: 'main', repoUrl: null });

    const { rows } = await database.pool.query(`
      select (select count(*)::int from workflow_states) as states,
             (select count(*)::int from project_counters) as counters`);
    expect(rows).toEqual([{ states: 3, counters: 1 }]);
  });

  it('answers 409 for a taken slug and leaves nothing behind', async () => {
    const { other, create } = await setup();
    const res = await create(other.auth, { name: 'Copy', slug: 'api' }).expect(409);
    expect(code(res.body)).toBe('CONFLICT');

    const { rows } = await database.pool.query('select count(*)::int as n from project_members');
    expect(rows).toEqual([{ n: 1 }]);
  });

  it.each([
    { name: 'x', slug: 'Bad Slug' },
    { name: '  ', slug: 'ok' },
    { name: 'x', slug: 'ok', repoUrl: 'javascript:alert(1)' },
  ])('rejects %o', async (body) => {
    const { owner, create } = await setup();
    await create(owner.auth, body).expect(400);
  });

  it('lists only my projects', async () => {
    const { app, other, create } = await setup();
    await create(other.auth, { name: 'Theirs', slug: 'theirs' }).expect(201);

    const res = await request(app).get(BASE).set('Authorization', other.auth).expect(200);
    expect((res.body as { items: Project[] }).items.map((item) => item.slug)).toEqual(['theirs']);
  });

  it('requires sign-in', async () => {
    const { app } = await setup();
    await request(app).get(BASE).expect(401);
  });
});

describe('access control', () => {
  it('hides a project from non-members exactly like a missing one', async () => {
    const { app, other, url } = await setup();
    for (const path of [url, `${url}/members`, `${BASE}/${MISSING}`, `${BASE}/not-a-uuid`]) {
      const res = await request(app).get(path).set('Authorization', other.auth).expect(404);
      expect(res.body).toMatchObject({ error: { message: 'Project not found' } });
    }
    await request(app).patch(url).set('Authorization', other.auth).send({ name: 'x' }).expect(404);
  });

  it.each<[ProjectRole, number, number]>([
    ['viewer', 403, 403],
    ['contributor', 403, 403],
    ['maintainer', 200, 403],
  ])('%s: update %i, add member %i', async (role, updateStatus, addStatus) => {
    const { app, other, url, addMember } = await setup();
    await createTestUser(database.db, 'third');
    await addMember('other', role).expect(201);

    await request(app).get(url).set('Authorization', other.auth).expect(200);
    await request(app)
      .patch(url)
      .set('Authorization', other.auth)
      .send({ name: 'Renamed' })
      .expect(updateStatus);
    await addMember('third', 'viewer', other.auth).expect(addStatus);
  });

  it('lists workflow states in board order', async () => {
    const { app, owner, url } = await setup();
    const res = await request(app).get(`${url}/states`).set('Authorization', owner.auth);
    expect((res.body as { items: { name: string }[] }).items.map((item) => item.name)).toEqual([
      'To do',
      'In progress',
      'Done',
    ]);
  });

  it('updates only the fields that were sent', async () => {
    const { app, owner, url } = await setup();
    const res = await request(app)
      .patch(url)
      .set('Authorization', owner.auth)
      .send({ description: 'New' })
      .expect(200);
    expect(res.body).toMatchObject({ name: 'API', description: 'New' });
    await request(app).patch(url).set('Authorization', owner.auth).send({}).expect(400);
  });
});

describe('members', () => {
  it('adds by login without exposing email, changes the role and removes', async () => {
    const { app, owner, other, url, addMember } = await setup();
    const added = (await addMember('OTHER', 'viewer').expect(201)).body as Member;
    expect(added).not.toHaveProperty('email');
    const memberUrl = `${url}/members/${other.id}`;

    await request(app)
      .patch(memberUrl)
      .set('Authorization', owner.auth)
      .send({ role: 'contributor' })
      .expect(200);
    const list = await request(app).get(`${url}/members`).set('Authorization', owner.auth);
    expect((list.body as { items: Member[] }).items.map((item) => item.role)).toEqual([
      'owner',
      'contributor',
    ]);

    await request(app).delete(memberUrl).set('Authorization', owner.auth).expect(204);
    await request(app).get(url).set('Authorization', other.auth).expect(404);
  });

  it('rejects duplicates, unknown logins and granting owner', async () => {
    const { addMember } = await setup();
    await addMember('other', 'viewer').expect(201);
    await addMember('other', 'viewer').expect(409);
    await addMember('nobody', 'viewer').expect(404);
    await addMember('other', 'owner').expect(400);
  });

  it('protects the owner', async () => {
    const { app, owner, url } = await setup();
    const memberUrl = `${url}/members/${owner.id}`;
    await request(app).delete(memberUrl).set('Authorization', owner.auth).expect(422);
    await request(app)
      .patch(memberUrl)
      .set('Authorization', owner.auth)
      .send({ role: 'viewer' })
      .expect(422);
  });

  it('cannot touch a member of another project through my project', async () => {
    const { app, owner, other, url, create } = await setup();
    await create(other.auth, { name: 'Theirs', slug: 'theirs' }).expect(201);
    await request(app)
      .delete(`${url}/members/${other.id}`)
      .set('Authorization', owner.auth)
      .expect(404);
  });

  it('keeps demo and real users apart', async () => {
    const { app, addMember, create } = await setup();
    await seedDatabase(database.db);
    await addMember('demo-viewer', 'viewer').expect(404);

    const { rows } = await database.pool.query<{ id: string }>(
      "select id from users where login = 'demo-viewer'",
    );
    const auth = demoAuth(rows[0]?.id ?? '');
    const mine = (await create(auth, { name: 'Demo own', slug: 'demo-own' }).expect(201))
      .body as Project;
    await request(app)
      .post(`${BASE}/${mine.id}/members`)
      .set('Authorization', auth)
      .send({ login: 'other', role: 'viewer' })
      .expect(404);
  });
});

describe('write rate limit', () => {
  it('counts per user', async () => {
    const { app, owner, other, url, create } = await setup();
    // setup() used one of the owner's 100 writes.
    for (let i = 0; i < 99; i += 1) {
      await request(app).patch(url).set('Authorization', owner.auth).send({ name: 'n' });
    }
    await request(app).patch(url).set('Authorization', owner.auth).send({ name: 'n' }).expect(429);
    await create(other.auth, { name: 'ok', slug: 'still-ok' }).expect(201);
  });
});
