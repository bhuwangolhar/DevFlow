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

async function setup(env: Env = buildTestEnv()) {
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
async function runJobs(env: Env = buildTestEnv()) {
  const queue = createJobQueue(database.db, 'test-worker');
  const [handler] = createWebhookJobHandlers(env, database.db);
  if (!handler) throw new Error('No handler');
  let job = await queue.claim();
  while (job) {
    await handler.run(job.payload, {
      jobId: job.id,
      attempt: job.attempts,
      signal: new AbortController().signal,
    });
    await queue.succeed(job);
    job = await queue.claim();
  }
}

const count = async (table: 'webhook_deliveries' | 'jobs') => {
  const { rows } = await database.pool.query<{ n: number }>(
    `select count(*)::int as n from ${table}`,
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
    expect((await log(hook.id))[0]).toMatchObject({ status: 'failed', responseStatus: 302 });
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
    expect(refused).toMatchObject({ status: 'failed', responseStatus: null });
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
    await runJobs(buildTestEnv({ ENCRYPTION_KEY: 'another-encryption-key-0123456789' }));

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

  it('cannot be created on a public https deployment yet', async () => {
    const { send } = await setup(buildTestEnv({ APP_ORIGIN: 'https://devflow.example.com' }));
    await send('post', '/webhooks', { url, eventTypes: ['issue.created'] }).expect(422);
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
