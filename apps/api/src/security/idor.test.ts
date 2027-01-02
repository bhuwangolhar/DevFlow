/**
 * Insecure direct object references: the attacker owns project B and knows ids from
 * project A. Using them under B's own URL must find nothing.
 */
import type { Board, Project } from '@devflow/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDatabase } from '../test/database';
import { createTestUser } from '../test/users';
import { createSecurityFixtures } from './fixtures';

const database = createTestDatabase();
let fx: Awaited<ReturnType<typeof createSecurityFixtures>>;
let attacker: { id: string; auth: string };
let theirs: string;
let mine: string;
const ids = {} as Record<'label' | 'state' | 'member' | 'comment' | 'thread' | 'token', string>;
const hook = {} as { id: string; delivery: string };

const idOf = (body: unknown) => (body as { id: string }).id;
const DIFF = '--- a/a.ts\n+++ b/a.ts\n@@ -1 +1 @@\n-a\n+b\n';

beforeAll(async () => {
  await database.reset();
  fx = await createSecurityFixtures(database.db);
  attacker = await createTestUser(database.db, 'attacker');
  const other: Project = await fx.createProject(attacker.auth, 'beta');
  theirs = `/api/v1/projects/${fx.project.id}`;
  mine = `/api/v1/projects/${other.id}`;
  const post = async (path: string, body: object, auth = fx.owner.auth) => {
    const res = await fx.call('POST', path, auth).send(body);
    if (res.status !== 201) {
      throw new Error(`${path} ${String(res.status)} ${JSON.stringify(res.body)}`);
    }
    return res.body as unknown;
  };

  ids.member = (await fx.member('colleague', 'contributor')).id;
  ids.label = idOf(await post(`${theirs}/labels`, { name: 'secret', color: '#000000' }));
  const board = (await fx.call('GET', `${theirs}/board`, fx.owner.auth)).body as Board;
  ids.state = board.columns[0]?.state.id ?? '';

  await post(`${theirs}/issues`, { title: 'Private issue' });
  ids.comment = idOf(await post(`${theirs}/issues/1/comments`, { body: 'Private' }));
  await post(`${theirs}/pulls`, { title: 'Private change', sourceBranch: 'f', diff: DIFF });
  const pull = await fx.call('GET', `${theirs}/pulls/2`, fx.owner.auth);
  ids.thread = idOf(
    await post(`${theirs}/pulls/2/comments`, {
      filePath: 'a.ts',
      line: 1,
      side: 'right',
      headSha: (pull.body as { headSha: string }).headSha,
      body: 'Private',
    }),
  );
  hook.id = idOf(
    await post(`${theirs}/webhooks`, {
      url: 'https://hooks.example.com/x',
      eventTypes: ['issue.created'],
    }),
  );
  await post(`${theirs}/issues`, { title: 'Triggers a delivery' });
  const log = await fx.call('GET', `${theirs}/webhooks/${hook.id}/deliveries`, fx.owner.auth);
  hook.delivery = (log.body as { items: { id: string }[] }).items[0]?.id ?? '';

  const token = await fx
    .call('POST', '/api/v1/me/tokens', fx.owner.auth)
    .send({ name: 'ci', scopes: ['issues:read'] })
    .expect(201);
  ids.token = idOf(token.body);

  // The attacker's own project has an issue and a pull request with the same kind of URL.
  await post(`${mine}/issues`, { title: 'Mine' }, attacker.auth);
  await post(`${mine}/pulls`, { title: 'Mine', sourceBranch: 'f', diff: DIFF }, attacker.auth);
});
afterAll(() => database.close());

describe("another project's ids under the attacker's project", () => {
  it.each([
    ['PATCH', () => `${mine}/labels/${ids.label}`, { name: 'x' }],
    ['DELETE', () => `${mine}/labels/${ids.label}`, {}],
    ['PATCH', () => `${mine}/states/${ids.state}`, { name: 'x' }],
    ['DELETE', () => `${mine}/states/${ids.state}`, {}],
    ['PATCH', () => `${mine}/members/${ids.member}`, { role: 'viewer' }],
    ['DELETE', () => `${mine}/members/${ids.member}`, {}],
    ['PATCH', () => `${mine}/issues/1/comments/${ids.comment}`, { body: 'x' }],
    ['DELETE', () => `${mine}/issues/1/comments/${ids.comment}`, {}],
    ['POST', () => `${mine}/pulls/2/comments/${ids.thread}/resolve`, {}],
    ['PATCH', () => `${mine}/webhooks/${hook.id}`, { isActive: false }],
    ['DELETE', () => `${mine}/webhooks/${hook.id}`, {}],
    ['GET', () => `${mine}/webhooks/${hook.id}/deliveries`, {}],
    ['POST', () => `${mine}/webhooks/${hook.id}/deliveries/${hook.delivery}/redeliver`, {}],
    ['DELETE', () => `/api/v1/me/tokens/${ids.token}`, {}],
  ] as const)('%s %# is not found', async (method, path, body) => {
    await fx.call(method, path(), attacker.auth).send(body).expect(404);
  });

  it('rejects foreign ids inside a request body', async () => {
    const send = (method: string, path: string, body: object) =>
      fx.call(method, path, attacker.auth).send(body);

    for (const body of [
      { title: 'x', labelIds: [ids.label] },
      { title: 'x', assigneeId: ids.member },
    ]) {
      await send('POST', `${mine}/issues`, body).expect(422);
    }
    await send('PATCH', `${mine}/issues/1`, { stateId: ids.state }).expect(422);
    await send('POST', `${mine}/issues/1/move`, {
      stateId: ids.state,
      afterId: null,
      beforeId: null,
    }).expect(422);
    const reply = await send('POST', `${mine}/pulls/2/comments`, {
      parentId: ids.thread,
      body: 'x',
    });
    expect([400, 404, 422]).toContain(reply.status);
  });

  it('left everything as it was', async () => {
    const count = async (sql: string) => (await database.pool.query<{ n: number }>(sql)).rows[0]?.n;
    expect(await count("select count(*)::int as n from labels where name = 'secret'")).toBe(1);
    expect(
      await count("select count(*)::int as n from issue_comments where body = 'Private'"),
    ).toBe(1);
    expect(
      await count('select count(*)::int as n from webhook_subscriptions where is_active'),
    ).toBe(1);
    expect(await count('select count(*)::int as n from api_tokens where revoked_at is null')).toBe(
      1,
    );
  });
});
