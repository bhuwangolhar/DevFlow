import type { Check, Project, Pull } from '@devflow/shared';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app';
import { createTestDatabase } from '../../test/database';
import { buildSilentLogger, buildTestEnv } from '../../test/helpers';
import { createTestUser } from '../../test/users';
import { base62, hashApiToken } from './token-format';

const database = createTestDatabase();
beforeEach(() => database.reset());
afterAll(() => database.close());

interface Created {
  id: string;
  token: string;
  prefix: string;
}

async function setup() {
  const app = createApp({ env: buildTestEnv(), logger: buildSilentLogger(), db: database.db });
  const owner = await createTestUser(database.db, 'owner');
  const other = await createTestUser(database.db, 'other');
  const project = (
    await request(app)
      .post('/api/v1/projects')
      .set('Authorization', owner.auth)
      .send({ name: 'API', slug: 'api' })
  ).body as Project;
  const base = `/api/v1/projects/${project.id}`;
  const send = (
    auth: string,
    method: 'get' | 'post' | 'patch' | 'delete',
    url: string,
    body?: object,
  ) => request(app)[method](url).set('Authorization', auth).send(body);
  const mint = async (scopes: string[], user = owner) => {
    const res = await send(user.auth, 'post', '/api/v1/me/tokens', { name: 'ci', scopes });
    const created = res.body as Created;
    return { ...created, auth: `Bearer ${created.token}` };
  };
  const pull = (
    await send(owner.auth, 'post', `${base}/pulls`, {
      title: 'Change',
      sourceBranch: 'x',
      diff: '--- a/x\n+++ b/x\n@@ -1 +1 @@\n-a\n+b\n',
    }).expect(201)
  ).body as Pull;
  const check = (auth: string, extra: object = {}) =>
    send(auth, 'post', `${base}/pulls/1/checks`, {
      headSha: pull.headSha,
      name: 'tests',
      status: 'completed',
      conclusion: 'failure',
      ...extra,
    });
  return { app, owner, other, base, send, mint, pull, check };
}

describe('token management', () => {
  it('shows the token once and stores only its hash', async () => {
    const { owner, send, mint } = await setup();
    const created = await mint(['checks:write']);
    expect(created.token).toMatch(/^dfp_[0-9A-Za-z]{43}$/);
    expect(created.prefix).toBe(created.token.slice(0, 8));

    const list = await send(owner.auth, 'get', '/api/v1/me/tokens').expect(200);
    expect(JSON.stringify(list.body)).not.toContain(created.token);
    const { rows } = await database.pool.query('select token_hash from api_tokens');
    expect(rows).toEqual([{ token_hash: hashApiToken(created.token) }]);
  });

  it('cannot revoke another user’s token', async () => {
    const { other, send, mint } = await setup();
    const { id } = await mint(['issues:read']);
    await send(other.auth, 'delete', `/api/v1/me/tokens/${id}`).expect(404);
  });
});

describe('token access', () => {
  it('enforces scopes', async () => {
    const { base, send, mint } = await setup();
    const reader = await mint(['issues:read']);
    await send(reader.auth, 'get', `${base}/issues`).expect(200);
    await send(reader.auth, 'post', `${base}/issues`, { title: 'x' }).expect(403);
    await send(reader.auth, 'get', `${base}/pulls`).expect(403);
  });

  it('is refused everywhere it was not invited, even with every scope', async () => {
    const { base, send, mint, pull } = await setup();
    const all = await mint([
      'issues:read',
      'issues:write',
      'pulls:read',
      'pulls:write',
      'checks:write',
    ]);
    for (const url of ['/api/v1/projects', base, `${base}/members`, `${base}/events`]) {
      await send(all.auth, 'get', url).expect(401);
    }
    await send(all.auth, 'get', '/api/v1/auth/me').expect(401);
    await send(all.auth, 'post', '/api/v1/me/tokens', {
      name: 'x',
      scopes: ['issues:read'],
    }).expect(401);
    await send(all.auth, 'post', `${base}/pulls/1/merge`, { expectedHeadSha: pull.headSha }).expect(
      401,
    );
  });

  it('keeps project roles: a token is no more than its user', async () => {
    const { base, send, mint, other } = await setup();
    const token = await mint(['issues:read'], other);
    await send(token.auth, 'get', `${base}/issues`).expect(404);
  });

  it('rejects revoked, expired and unknown tokens', async () => {
    const { owner, base, send, mint } = await setup();
    const revoked = await mint(['issues:read']);
    const expired = await mint(['issues:read']);
    await send(owner.auth, 'delete', `/api/v1/me/tokens/${revoked.id}`).expect(204);
    await database.pool.query("update api_tokens set expires_at = now() - interval '1s'");
    for (const auth of [revoked.auth, expired.auth, `Bearer dfp_${'a'.repeat(43)}`]) {
      await send(auth, 'get', `${base}/issues`).expect(401);
    }
  });

  it('records last use at most once a minute', async () => {
    const { base, send, mint } = await setup();
    const token = await mint(['issues:read']);
    const lastUsed = async () => {
      await send(token.auth, 'get', `${base}/issues`).expect(200);
      const { rows } = await database.pool.query<{ last_used_at: Date }>(
        'select last_used_at from api_tokens',
      );
      return rows[0]?.last_used_at.getTime();
    };
    expect(await lastUsed()).toBe(await lastUsed());
  });
});

describe('checks API', () => {
  it('creates, then updates, and records only new results', async () => {
    const { owner, base, send, mint, check } = await setup();
    const ci = await mint(['checks:write']);
    await check(ci.auth, { status: 'in_progress', conclusion: null }).expect(201);
    await check(ci.auth).expect(200);
    await check(ci.auth).expect(200);
    await check(ci.auth, { conclusion: 'success' }).expect(200);

    const list = (await send(owner.auth, 'get', `${base}/pulls/1/checks`)).body as {
      items: Check[];
    };
    expect(list.items).toMatchObject([{ name: 'tests', conclusion: 'success' }]);
    const { rows } = await database.pool.query(
      "select payload->>'conclusion' as c from events where type = 'check.completed' order by id",
    );
    expect(rows).toEqual([{ c: 'failure' }, { c: 'success' }]);
  });

  it('needs a token with checks:write, and a consistent body', async () => {
    const { owner, mint, check } = await setup();
    await check(owner.auth).expect(401);
    await check((await mint(['pulls:write'])).auth).expect(403);
    const ci = await mint(['checks:write']);
    await check(ci.auth, { conclusion: null }).expect(400);
    await check(ci.auth, { detailsUrl: 'javascript:alert(1)' }).expect(400);
  });

  it('stops showing results for an old head', async () => {
    const { owner, base, send, mint, check } = await setup();
    await check((await mint(['checks:write'])).auth).expect(201);
    await send(owner.auth, 'post', `${base}/pulls/1/revisions`, {
      diff: '--- a/x\n+++ b/x\n@@ -1 +1 @@\n-a\n+c\n',
    }).expect(201);
    const list = await send(owner.auth, 'get', `${base}/pulls/1/checks`);
    expect(list.body).toEqual({ items: [] });
  });
});

describe('base62', () => {
  it('always has 43 characters', () => {
    expect(base62(Buffer.alloc(32, 0))).toBe('0'.repeat(43));
    expect(base62(Buffer.alloc(32, 255))).toHaveLength(43);
  });
});
