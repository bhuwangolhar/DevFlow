/**
 * What receivers can rely on. Every event type is produced through the real API, and the
 * shape of each body is compared with a committed snapshot.
 */
import {
  eventPayloads,
  WEBHOOK_EVENT_TYPES,
  webhookEnvelopeSchema,
  type Board,
  type Pull,
} from '@devflow/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createSecurityFixtures } from '../../security/fixtures';
import { createTestDatabase } from '../../test/database';

const database = createTestDatabase();
const bodies = new Map<string, Record<string, unknown>>();

beforeAll(async () => {
  await database.reset();
  const fx = await createSecurityFixtures(database.db);
  const base = `/api/v1/projects/${fx.project.id}`;
  const post = async (path: string, body: object = {}, auth = fx.owner.auth) => {
    const res = await fx.call('POST', `${base}${path}`, auth).send(body);
    if (res.status >= 300) {
      throw new Error(`${path} ${String(res.status)} ${JSON.stringify(res.body)}`);
    }
    return res.body as unknown;
  };
  const diff = (line: string) => `--- a/a.ts\n+++ b/a.ts\n@@ -1 +1 @@\n-a\n+${line}\n`;
  const open = async () =>
    (await post('/pulls', { title: 'Change', sourceBranch: 'f', diff: diff('b') })) as Pull;

  await post('/webhooks', {
    url: 'https://hooks.example.com/x',
    eventTypes: WEBHOOK_EVENT_TYPES,
  });
  await post('/issues', { title: 'Bug' });
  await fx.call('PATCH', `${base}/issues/1`, fx.owner.auth).send({ title: 'A bug' }).expect(200);
  const board = (await fx.call('GET', `${base}/board`, fx.owner.auth)).body as Board;
  await post('/issues/1/move', {
    stateId: board.columns[1]?.state.id,
    beforeId: null,
    afterId: null,
  });
  await post('/issues/1/comments', { body: 'Seen' });

  const first = await open();
  const n = String(first.number);
  const updated = (await post(`/pulls/${n}/revisions`, { diff: diff('c') })) as Pull;
  const head = updated.headSha;
  await post(`/pulls/${n}/reviews`, { state: 'commented', body: 'ok', headSha: head });
  await post(`/pulls/${n}/comments`, {
    filePath: 'a.ts',
    line: 1,
    side: 'right',
    headSha: head,
    body: 'Here',
  });
  await post(
    `/pulls/${n}/checks`,
    { headSha: head, name: 'tests', status: 'completed', conclusion: 'success' },
    await fx.token(fx.owner.auth, ['checks:write']),
  );
  await post(`/pulls/${n}/merge`, { expectedHeadSha: head });
  await post(`/pulls/${String((await open()).number)}/close`);

  const { rows } = await database.pool.query<{ payload: Record<string, unknown> }>(
    'select payload from webhook_deliveries order by event_id',
  );
  for (const { payload } of rows) bodies.set(String(payload.type), payload);
});
afterAll(() => database.close());

/** Field names and value types, without the values. */
function shape(value: unknown): unknown {
  if (Array.isArray(value)) return value.length > 0 ? [shape(value[0])] : [];
  if (value === null) return 'null';
  if (typeof value !== 'object') return typeof value;
  return Object.fromEntries(
    Object.entries(value)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([key, inner]) => [key, shape(inner)]),
  );
}

describe('webhook payload contract', () => {
  it('covers every event type', () => {
    expect([...bodies.keys()].sort()).toEqual([...WEBHOOK_EVENT_TYPES].sort());
  });

  it.each(WEBHOOK_EVENT_TYPES)('%s matches its schema and shape', (type) => {
    const envelope = webhookEnvelopeSchema.strict().parse(bodies.get(type));
    const { entityType, entityId, ...data } = envelope.data;
    expect(entityType).toEqual(expect.any(String));
    expect(entityId).toEqual(expect.any(String));
    // Strict: a field the schema does not name would be an undocumented promise.
    expect(() => eventPayloads[type].strict().parse(data)).not.toThrow();
    expect(shape(envelope)).toMatchSnapshot();
  });
});
