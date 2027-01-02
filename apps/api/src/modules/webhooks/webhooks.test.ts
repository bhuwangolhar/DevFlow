import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { CreatedWebhook, Project, WebhookDelivery, WebhookEnvelope } from '@devflow/shared';
import request from 'supertest';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app';
import { createUnitOfWork } from '../../common/unit-of-work';
import type { Env } from '../../config/env';
import { createTestDatabase } from '../../test/database';
import { buildSilentLogger, buildTestEnv } from '../../test/helpers';
import { createTestUser } from '../../test/users';
import { recordEvent } from '../events';
import { createJobQueue } from '../jobs';
import { createWebhookJobHandlers } from './index';
import { MAX_DELIVERY_ATTEMPTS } from './retry-schedule';
import { signPayload } from './signature';

const database = createTestDatabase();
beforeEach(() => database.reset());
afterAll(() => database.close());

interface Received {
  headers: IncomingHttpHeaders;
  body: string;
}

let receiver: Server | undefined;
afterEach(() => {
  receiver?.closeAllConnections();
  receiver?.close();
  receiver = undefined;
});

/** A real server on localhost, so the request on the wire is what gets checked. */
async function listen(status = 200, reply = 'thanks', headers: Record<string, string> = {}) {
  const received: Received[] = [];
  receiver = createServer((req, res) => {
    let body = '';
    req.setEncoding('utf8');
    req.on('data', (chunk: string) => (body += chunk));
    req.on('end', () => {
      received.push({ headers: req.headers, body });
      res.writeHead(status, headers).end(reply);
    });
  });
  await new Promise<void>((resolve) => receiver?.listen(0, '127.0.0.1', resolve));
  const { port } = receiver.address() as AddressInfo;
  return { url: `http://127.0.0.1:${String(port)}/hook`, received };
}

/** The receivers here run on localhost, which needs the development flag. */
const localEnv = (overrides: Partial<Env> = {}) =>
  buildTestEnv({ ALLOW_PRIVATE_WEBHOOK_TARGETS: true, ...overrides });

async function setup(env: Env = localEnv()) {
  const app = createApp({ env, logger: buildSilentLogger(), db: database.db });
  const owner = await createTestUser(database.db, 'owner');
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
  const subscribe = async (url: string, eventTypes = ['issue.created']) =>
    (await send('post', '/webhooks', { url, eventTypes }).expect(201)).body as CreatedWebhook;
  const openIssue = () => send('post', '/issues', { title: 'Broken build' }).expect(201);
  const log = async (id: string) =>
    (
      (await send('get', `/webhooks/${id}/deliveries`).expect(200)).body as {
        items: WebhookDelivery[];
      }
    ).items;
  return { app, owner, project, send, subscribe, openIssue, log };
}

/** What the worker does, one job at a time, so a test controls when delivery happens. */
async function runJobs(env: Env = localEnv()) {
  const queue = createJobQueue(database.db, 'test-worker');
  const [handler] = createWebhookJobHandlers(env, database.db);
  if (!handler) throw new Error('No handler');
  let job = await queue.claim();
  while (job) {
    // Issues also queue other work, which this test has no handler for.
    if (job.type === handler.type) {
      await handler.run(job.payload, {
        jobId: job.id,
        attempt: job.attempts,
        signal: new AbortController().signal,
      });
    }
    await queue.succeed(job);
    job = await queue.claim();
  }
}

const count = async (table: 'webhook_deliveries' | 'jobs') => {
  const { rows } = await database.pool.query<{ n: number }>(
    table === 'jobs'
      ? "select count(*)::int as n from jobs where type = 'webhook.deliver'"
      : `select count(*)::int as n from ${table}`,
  );
  return rows[0]?.n;
};

const queuedJobs = async () => {
  const { rows } = await database.pool.query<{ n: number }>(
    "select count(*)::int as n from jobs where status = 'queued' and type = 'webhook.deliver'",
  );
  return rows[0]?.n;
};

describe('delivery', () => {
  it('sends a signed envelope that the receiver can verify', async () => {
    const { url, received } = await listen();
    const { owner, project, subscribe, openIssue, log } = await setup();
    const hook = await subscribe(url);
    await openIssue();
    await runJobs();

    expect(received).toHaveLength(1);
    const [{ headers, body }] = received as [Received];
    const timestamp = String(headers['x-devflow-timestamp']);
    expect(headers['x-devflow-signature-256']).toBe(signPayload(hook.secret, timestamp, body));
    expect(Math.abs(Date.now() / 1000 - Number(timestamp))).toBeLessThan(60);
    expect(headers['x-devflow-event']).toBe('issue.created');

    const envelope = JSON.parse(body) as WebhookEnvelope;
    expect(envelope).toMatchObject({
      type: 'issue.created',
      project: { id: project.id, slug: 'api', name: 'API' },
      actor: { id: owner.id, login: 'owner' },
      data: { number: 1, title: 'Broken build', entityType: 'issue' },
    });

    const [delivery] = await log(hook.id);
    expect(delivery).toMatchObject({
      id: headers['x-devflow-delivery'],
      eventId: envelope.id,
      status: 'succeeded',
      attempts: 1,
      responseStatus: 200,
      responseSnippet: 'thanks',
    });
  });

  it('sends once even if the job runs again', async () => {
    const { url, received } = await listen();
    const { subscribe, openIssue } = await setup();
    await subscribe(url);
    await openIssue();
    await runJobs();
    // As if the worker died after recording the result but before finishing the job.
    await database.pool.query("update jobs set status = 'queued'");
    await runJobs();

    expect(received).toHaveLength(1);
  });

  it('records a refusal, without following redirects', async () => {
    const { url, received } = await listen(302, 'moved', { location: '/elsewhere' });
    const { subscribe, openIssue, log } = await setup();
    const hook = await subscribe(url);
    await openIssue();
    await runJobs();

    expect(received).toHaveLength(1);
    expect((await log(hook.id))[0]).toMatchObject({ status: 'pending', responseStatus: 302 });
  });

  it('records a network failure and keeps only the start of a large reply', async () => {
    const { url } = await listen(500, `\u0000${'x'.repeat(200_000)}`);
    const { subscribe, openIssue, log } = await setup();
    const big = await subscribe(url);
    // Nothing listens on port 9.
    const down = await subscribe('http://127.0.0.1:9/hook');
    await openIssue();
    await runJobs();

    expect((await log(big.id))[0]?.responseSnippet).toBe('x'.repeat(999));
    const [refused] = await log(down.id);
    expect(refused).toMatchObject({ status: 'pending', responseStatus: null });
    expect(refused?.responseSnippet).toMatch(/^Request failed/);
  });

  it('does not send once the webhook is disabled', async () => {
    const { url, received } = await listen();
    const { send, subscribe, openIssue, log } = await setup();
    const hook = await subscribe(url);
    await openIssue();
    await send('patch', `/webhooks/${hook.id}`, { isActive: false }).expect(200);
    await runJobs();

    expect(received).toHaveLength(0);
    expect((await log(hook.id))[0]?.responseSnippet).toBe('The webhook was disabled');
  });

  it('says so when the encryption key no longer matches', async () => {
    const { url, received } = await listen();
    const { subscribe, openIssue, log } = await setup();
    const hook = await subscribe(url);
    await openIssue();
    await runJobs(localEnv({ ENCRYPTION_KEY: 'another-encryption-key-0123456789' }));

    expect(received).toHaveLength(0);
    expect((await log(hook.id))[0]?.responseSnippet).toMatch(/cannot be read/);
  });
});

describe('fan-out', () => {
  it('queues only for active webhooks that chose the event', async () => {
    const { send, subscribe, openIssue } = await setup();
    await subscribe('http://127.0.0.1:9/a', ['issue.created']);
    await subscribe('http://127.0.0.1:9/b', ['pr.merged']);
    const off = await subscribe('http://127.0.0.1:9/c');
    await send('patch', `/webhooks/${off.id}`, { isActive: false }).expect(200);
    await openIssue();

    expect(await count('webhook_deliveries')).toBe(1);
    expect(await count('jobs')).toBe(1);
  });

  it('leaves no delivery and no job when the change rolls back', async () => {
    const { owner, project, subscribe } = await setup();
    await subscribe('http://127.0.0.1:9/a');
    const change = createUnitOfWork(database.db)(async (tx) => {
      await recordEvent(tx, {
        type: 'issue.created',
        projectId: project.id,
        actorId: owner.id,
        entityId: project.id,
        payload: { number: 1, title: 'x' },
      });
      throw new Error('boom');
    });

    await expect(change).rejects.toThrow('boom');
    expect(await count('webhook_deliveries')).toBe(0);
    expect(await count('jobs')).toBe(0);
  });
});

describe('managing webhooks', () => {
  const url = 'http://127.0.0.1:9/hook';

  it('shows the secret once and stores it encrypted', async () => {
    const { send, subscribe } = await setup();
    const hook = await subscribe(url);
    expect(hook.secret).toMatch(/^whsec_/);

    const list = await send('get', '/webhooks').expect(200);
    expect(JSON.stringify(list.body)).not.toContain('secret');
    const { rows } = await database.pool.query<{ secret_encrypted: string }>(
      'select secret_encrypted from webhook_subscriptions',
    );
    expect(rows[0]?.secret_encrypted).toMatch(/^v1\./);
    expect(rows[0]?.secret_encrypted).not.toContain(hook.secret);
  });

  it('is for maintainers only, and never reaches into another project', async () => {
    const { app, owner, send, subscribe } = await setup();
    const hook = await subscribe(url);
    const writer = await createTestUser(database.db, 'writer');
    await send('post', '/members', { login: 'writer', role: 'contributor' }).expect(201);
    await send('get', '/webhooks', undefined, writer.auth).expect(403);
    await send('delete', `/webhooks/${hook.id}`, undefined, writer.auth).expect(403);

    const other = (
      await request(app)
        .post('/api/v1/projects')
        .set('Authorization', owner.auth)
        .send({ name: 'Other', slug: 'other' })
    ).body as Project;
    const foreign = `/api/v1/projects/${other.id}/webhooks/${hook.id}`;
    const as = (method: 'get' | 'patch' | 'delete', path: string) =>
      request(app)[method](path).set('Authorization', owner.auth);
    await as('get', `${foreign}/deliveries`).expect(404);
    await as('patch', foreign).send({ isActive: false }).expect(404);
    await as('delete', foreign).expect(404);
  });

  it('rejects bad input and stops at ten', async () => {
    const { send, subscribe } = await setup();
    for (const body of [
      { url: 'ftp://example.com', eventTypes: ['issue.created'] },
      { url: 'https://user:pw@example.com', eventTypes: ['issue.created'] },
      { url, eventTypes: [] },
      { url, eventTypes: ['issue.deleted'] },
    ]) {
      await send('post', '/webhooks', body).expect(400);
    }
    for (let i = 0; i < 10; i += 1) await subscribe(url);
    await send('post', '/webhooks', { url, eventTypes: ['issue.created'] }).expect(422);
  });

  it('does not count anonymous requests against a signed-in user', async () => {
    const { app, project, subscribe } = await setup();
    for (let i = 0; i < 61; i += 1) {
      await request(app).post(`/api/v1/projects/${project.id}/webhooks`).expect(401);
    }
    await subscribe(url);
  });

  it('deletes the log with the webhook', async () => {
    const { send, subscribe, openIssue } = await setup();
    const hook = await subscribe(url);
    await openIssue();
    await send('delete', `/webhooks/${hook.id}`).expect(204);

    expect(await count('webhook_deliveries')).toBe(0);
    // The job is still queued, finds nothing and finishes quietly.
    await expect(runJobs()).resolves.toBeUndefined();
  });
});

/** Makes every waiting retry due, instead of waiting hours in a test. */
const skipTheWait = () =>
  database.pool.query("update jobs set run_at = now() where status = 'queued'");

async function failingThenHealthy(failures: number) {
  const statuses: number[] = [];
  receiver = createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      const status = statuses.length < failures ? 500 : 200;
      statuses.push(status);
      res.writeHead(status).end();
    });
  });
  await new Promise<void>((resolve) => receiver?.listen(0, '127.0.0.1', resolve));
  const { port } = receiver.address() as AddressInfo;
  return { url: `http://127.0.0.1:${String(port)}/hook`, statuses };
}

describe('retries', () => {
  it('waits, tries again and succeeds', async () => {
    const { url, statuses } = await failingThenHealthy(2);
    const { subscribe, openIssue, log } = await setup();
    const hook = await subscribe(url);
    await openIssue();
    await runJobs();

    const [first] = await log(hook.id);
    expect(first).toMatchObject({ status: 'pending', attempts: 1, responseStatus: 500 });
    const wait = Date.parse(first?.nextAttemptAt ?? '') - Date.now();
    expect(wait).toBeGreaterThan(5_000);
    expect(wait).toBeLessThan(13_000);
    // Not due yet, so nothing happens.
    await runJobs();
    expect(statuses).toEqual([500]);

    for (let i = 0; i < 2; i += 1) {
      await skipTheWait();
      await runJobs();
    }
    expect(statuses).toEqual([500, 500, 200]);
    expect((await log(hook.id))[0]).toMatchObject({
      status: 'succeeded',
      attempts: 3,
      nextAttemptAt: null,
    });
  });

  it('gives up after the last retry, and a redelivery starts a new round', async () => {
    const { url, statuses } = await failingThenHealthy(MAX_DELIVERY_ATTEMPTS + 1);
    const { send, subscribe, openIssue, log } = await setup();
    const hook = await subscribe(url);
    await openIssue();
    for (let i = 0; i < MAX_DELIVERY_ATTEMPTS; i += 1) {
      await skipTheWait();
      await runJobs();
    }
    const [dead] = await log(hook.id);
    expect(dead).toMatchObject({ status: 'dead', attempts: 8, nextAttemptAt: null });
    expect(await queuedJobs()).toBe(0);

    const redeliver = `/webhooks/${hook.id}/deliveries/${dead?.id ?? ''}/redeliver`;
    await send('post', redeliver).expect(202);
    // Waiting already: a second click must not send it twice.
    await send('post', redeliver).expect(409);
    await runJobs();
    expect((await log(hook.id))[0]).toMatchObject({ status: 'pending', attempts: 9 });

    await skipTheWait();
    await runJobs();
    expect((await log(hook.id))[0]).toMatchObject({ status: 'succeeded', attempts: 10 });
    expect(statuses).toHaveLength(10);
  });

  it('records one result and one retry when two workers run the same job', async () => {
    const { url } = await failingThenHealthy(99);
    const { subscribe, openIssue, log } = await setup();
    const hook = await subscribe(url);
    await openIssue();
    await database.pool.query("delete from jobs where type <> 'webhook.deliver'");
    const job = await createJobQueue(database.db, 'a').claim();
    const [handler] = createWebhookJobHandlers(localEnv(), database.db);
    const context = { jobId: job?.id ?? '', attempt: 1, signal: new AbortController().signal };

    await Promise.all([handler?.run(job?.payload, context), handler?.run(job?.payload, context)]);

    expect((await log(hook.id))[0]).toMatchObject({ attempts: 1 });
    expect(await queuedJobs()).toBe(1);
  });

  it('redelivers only for maintainers, own deliveries and enabled webhooks', async () => {
    const { send, subscribe, openIssue, log } = await setup();
    const hook = await subscribe('http://127.0.0.1:9/a');
    const second = await subscribe('http://127.0.0.1:9/b');
    await openIssue();
    const [delivery] = await log(hook.id);
    const path = (webhookId: string) =>
      `/webhooks/${webhookId}/deliveries/${delivery?.id ?? ''}/redeliver`;
    await database.pool.query("update webhook_deliveries set status = 'dead'");

    const writer = await createTestUser(database.db, 'writer');
    await send('post', '/members', { login: 'writer', role: 'contributor' }).expect(201);
    await send('post', path(hook.id), undefined, writer.auth).expect(403);
    await send('post', path(second.id)).expect(404);
    await send('patch', `/webhooks/${hook.id}`, { isActive: false }).expect(200);
    await send('post', path(hook.id)).expect(422);
  });
});

describe('without the development flag', () => {
  it('refuses private URLs when a webhook is saved', async () => {
    const { send } = await setup(buildTestEnv());
    for (const url of ['http://127.0.0.1/x', 'http://10.0.0.5/x', 'http://localhost:9000/x']) {
      await send('post', '/webhooks', { url, eventTypes: ['issue.created'] }).expect(422);
    }
    // Changing an accepted URL afterwards is checked too.
    const hook = (
      await send('post', '/webhooks', {
        url: 'https://hooks.example.com/x',
        eventTypes: ['issue.created'],
      }).expect(201)
    ).body as CreatedWebhook;
    await send('patch', `/webhooks/${hook.id}`, { url: 'http://169.254.169.254/' }).expect(422);
  });

  it('refuses them again at send time, without retrying', async () => {
    const { url, received } = await listen();
    // Saved while allowed, then sent by a server that does not allow it.
    const { subscribe, openIssue, log } = await setup();
    const hook = await subscribe(url);
    await openIssue();
    await runJobs(buildTestEnv());

    expect(received).toHaveLength(0);
    expect((await log(hook.id))[0]).toMatchObject({
      status: 'failed',
      responseSnippet: 'Blocked: The address is not a public one',
    });
    expect(await queuedJobs()).toBe(0);
  });
});
