import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { SOCKET_PATH, type ActivityEvent, type Project, type SubscribeAck } from '@devflow/shared';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { io, type Socket } from 'socket.io-client';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../app';
import { createUnitOfWork } from '../../common/unit-of-work';
import { createTestDatabase } from '../../test/database';
import { getTestDatabaseUrl } from '../../test/database-url';
import { buildSilentLogger, buildTestEnv } from '../../test/helpers';
import { createTestUser } from '../../test/users';
import { recordEvent } from '../events';
import { createRealtime, type Realtime } from './realtime';

const database = createTestDatabase();
const env = buildTestEnv({ DATABASE_DIRECT_URL: getTestDatabaseUrl() });
const app = createApp({ env, logger: buildSilentLogger(), db: database.db });
let server: Server;
let realtime: Realtime;
let url: string;
const sockets: Socket[] = [];

beforeEach(async () => {
  await database.reset();
  server = createServer(app);
  realtime = createRealtime({ server, db: database.db, env, logger: buildSilentLogger() });
  await new Promise<void>((resolve) => server.listen(0, resolve));
  url = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
  await realtime.ready;
});
afterEach(async () => {
  for (const socket of sockets.splice(0)) socket.close();
  await realtime.close();
  await new Promise((resolve) => server.close(resolve));
});
afterAll(() => database.close());

async function setup() {
  const owner = await createTestUser(database.db, 'owner');
  const other = await createTestUser(database.db, 'other');
  const project = (
    await request(app)
      .post('/api/v1/projects')
      .set('Authorization', owner.auth)
      .send({ name: 'API', slug: 'api' })
  ).body as Project;
  const base = `/api/v1/projects/${project.id}`;
  const post = (path: string, body: object) =>
    request(app).post(`${base}${path}`).set('Authorization', owner.auth).send(body);
  const createIssue = (title: string) => post('/issues', { title }).expect(201);
  return { owner, other, project, base, post, createIssue };
}

const tokenOf = (user: { auth: string }) => user.auth.replace('Bearer ', '');

function open(token: string, extra: { origin?: string } = {}) {
  const socket = io(url, {
    path: SOCKET_PATH,
    transports: ['websocket'],
    auth: { token },
    reconnection: false,
    ...(extra.origin && { extraHeaders: { origin: extra.origin } }),
  });
  sockets.push(socket);
  const received: ActivityEvent[] = [];
  socket.on('event', (event: ActivityEvent) => received.push(event));
  const titles = () => received.map((event) => event.payload.title);
  const subscribe = (projectId: string, lastEventId?: number) =>
    socket
      .timeout(3000)
      .emitWithAck('subscribe', { projectId, lastEventId }) as Promise<SubscribeAck>;
  return { socket, titles, subscribe };
}

const connected = (socket: Socket) =>
  new Promise<string>((resolve) => {
    socket.on('connect', () => resolve('connected'));
    socket.on('connect_error', (error) => resolve(error.message));
  });

const settle = () => new Promise((resolve) => setTimeout(resolve, 200));

describe('connecting', () => {
  it('rejects a bad or expired token', async () => {
    const { owner } = await setup();
    const expired = jwt.sign({ exp: Math.floor(Date.now() / 1000) - 5 }, env.JWT_ACCESS_SECRET, {
      subject: owner.id,
      issuer: 'devflow',
      audience: 'devflow-web',
    });
    await expect(connected(open('nonsense').socket)).resolves.toBe('UNAUTHORIZED');
    await expect(connected(open(expired).socket)).resolves.toBe('UNAUTHORIZED');
    await expect(connected(open(tokenOf(owner)).socket)).resolves.toBe('connected');
  });

  it('rejects a foreign origin', async () => {
    const { owner } = await setup();
    const { socket } = open(tokenOf(owner), { origin: 'https://evil.example' });
    await expect(connected(socket)).resolves.not.toBe('connected');
  });
});

describe('subscribing', () => {
  it('refuses non-members and malformed requests', async () => {
    const { other, project, createIssue } = await setup();
    const client = open(tokenOf(other));
    await expect(client.subscribe(project.id)).resolves.toEqual({ ok: false, code: 'NOT_FOUND' });
    await expect(client.subscribe('nope')).resolves.toEqual({ ok: false, code: 'BAD_REQUEST' });
    await createIssue('private');
    await settle();
    expect(client.titles()).toEqual([]);
  });

  it('delivers committed changes in order, and nothing that rolled back', async () => {
    const { owner, project, createIssue } = await setup();
    const client = open(tokenOf(owner));
    await client.subscribe(project.id);

    await createUnitOfWork(database.db)(async (tx) => {
      await recordEvent(tx, {
        type: 'issue.created',
        projectId: project.id,
        actorId: owner.id,
        entityId: project.id,
        payload: { number: 9, title: 'rolled back' },
      });
      throw new Error('no');
    }).catch(() => undefined);
    await createIssue('a');
    await createIssue('b');

    await vi.waitFor(() => expect(client.titles()).toEqual(['a', 'b']));
  });

  it('replays what was missed since lastEventId', async () => {
    const { owner, project, createIssue } = await setup();
    await createIssue('seen');
    const first = open(tokenOf(owner));
    const ack = await first.subscribe(project.id);
    const lastSeen = ack.ok ? ack.latestEventId : -1;
    first.socket.close();
    await createIssue('missed 1');
    await createIssue('missed 2');

    const again = open(tokenOf(owner));
    await expect(again.subscribe(project.id, lastSeen)).resolves.toMatchObject({
      truncated: false,
    });
    await vi.waitFor(() => expect(again.titles()).toEqual(['missed 1', 'missed 2']));
  });

  it('asks for a reload instead of replaying more than 200', async () => {
    const { owner, project } = await setup();
    await database.pool.query(
      `insert into events (project_id, actor_id, type, entity_type, entity_id, payload)
       select $1, $2, 'issue.created', 'issue', $1, '{"number":1,"title":"x"}'
       from generate_series(1, 201)`,
      [project.id, owner.id],
    );
    const client = open(tokenOf(owner));
    await expect(client.subscribe(project.id, 0)).resolves.toMatchObject({ truncated: true });
    expect(client.titles()).toEqual([]);
  });

  it('stops sending to a removed member', async () => {
    const { owner, other, project, base, post, createIssue } = await setup();
    await post('/members', { login: 'other', role: 'viewer' }).expect(201);
    const client = open(tokenOf(other));
    await client.subscribe(project.id);
    await createIssue('before');
    await vi.waitFor(() => expect(client.titles()).toEqual(['before']));

    await request(app).delete(`${base}/members/${other.id}`).set('Authorization', owner.auth);
    await createIssue('after');
    await settle();
    expect(client.titles()).toEqual(['before']);
  });
});

describe('listener recovery', () => {
  it('reconnects and sends what happened while it was down', async () => {
    const { owner, project, createIssue } = await setup();
    const client = open(tokenOf(owner));
    await client.subscribe(project.id);

    await database.pool.query(
      `select pg_terminate_backend(pid) from pg_stat_activity
       where datname = current_database() and query ilike 'listen%'`,
    );
    await createIssue('during outage');
    await vi.waitFor(() => expect(client.titles()).toEqual(['during outage']), { timeout: 5000 });
  });
});
