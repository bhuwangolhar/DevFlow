import type { Session } from '@devflow/shared';
import jwt from 'jsonwebtoken';
import request, { type Response } from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app';
import type { Env } from '../../config/env';
import { seedDatabase } from '../../db/seeds/seed-database';
import { createTestDatabase } from '../../test/database';
import { buildSilentLogger, buildTestEnv } from '../../test/helpers';
import { GOOD_CODE, startMockGitHub } from '../../test/mock-github';
import { createGitHubClient } from './github-client';

const database = createTestDatabase();
let mock: Awaited<ReturnType<typeof startMockGitHub>>;

beforeAll(async () => {
  mock = await startMockGitHub();
});
beforeEach(async () => {
  await database.reset();
  await seedDatabase(database.db);
  mock.calls.length = 0;
});
afterAll(async () => {
  await mock.close();
  await database.close();
});

// A new app per test also gives each test a fresh rate limiter.
function buildApp(overrides: Partial<Env> = {}) {
  return createApp({
    env: buildTestEnv({ DEMO_MODE: true, ...overrides }),
    logger: buildSilentLogger(),
    db: database.db,
    github: createGitHubClient({
      clientId: 'mock-id',
      clientSecret: 'mock-secret',
      oauthBaseUrl: mock.url,
      apiBaseUrl: mock.url,
    }),
  });
}
type App = ReturnType<typeof buildApp>;

const post = (app: App, path: string, cookie = '') =>
  request(app)
    .post(`/api/v1/auth/${path}`)
    .set('X-Requested-With', 'devflow-web')
    .set('Cookie', cookie);

const setCookies = (res: Response) => res.get('Set-Cookie') ?? [];
const cookiePair = (res: Response, name: string) =>
  setCookies(res)
    .find((item) => item.startsWith(`${name}=`))
    ?.split(';')[0] ?? '';
const refreshPair = (res: Response) => cookiePair(res, 'devflow_refresh');
const me = (app: App, token: string) =>
  request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${token}`);

async function start(app: App) {
  const res = await request(app).get('/api/v1/auth/github/start').expect(302);
  const location = new URL(res.get('Location') ?? '');
  return {
    location,
    state: location.searchParams.get('state') ?? '',
    cookie: cookiePair(res, 'devflow_oauth_state'),
    raw: setCookies(res).join(),
  };
}

const callback = (app: App, query: Record<string, string>, cookie = '') =>
  request(app).get('/api/v1/auth/github/callback').query(query).set('Cookie', cookie);

async function githubSignIn(app: App) {
  const { state, cookie } = await start(app);
  return callback(app, { code: GOOD_CODE, state }, cookie).expect(302);
}

describe('GitHub OAuth', () => {
  it('redirects with minimal scope and a signed state cookie', async () => {
    const { location, state, raw } = await start(buildApp());

    expect(location.searchParams.get('scope')).toBe('read:user user:email');
    expect(location.searchParams.get('redirect_uri')).toBe(
      'http://localhost:5173/api/v1/auth/github/callback',
    );
    expect(state.length).toBeGreaterThanOrEqual(43);
    expect(raw).toContain('devflow_oauth_state=s%3A');
    expect(raw).toContain('HttpOnly');
    expect(raw).toContain('SameSite=Lax');
  });

  it('signs in, sets a strict refresh cookie and puts no token in the URL', async () => {
    const app = buildApp();
    const res = await githubSignIn(app);

    expect(res.get('Location')).toBe('http://localhost:5173/app');
    const cookie = setCookies(res).find((item) => item.startsWith('devflow_refresh=')) ?? '';
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Strict/);
    expect(cookie).toContain('Path=/api/v1/auth');

    const session = (await post(app, 'refresh', refreshPair(res)).expect(200)).body as Session;
    expect(session.user).toMatchObject({
      login: 'octo',
      email: 'octo@example.com',
      isDemo: false,
    });
  });

  it('finds the same user by GitHub id after a rename', async () => {
    const app = buildApp();
    await githubSignIn(app);
    mock.profile.login = 'renamed';
    await githubSignIn(app);
    mock.profile.login = 'octo';

    const { rows } = await database.pool.query('select login from users where github_id = 4242');
    expect(rows).toEqual([{ login: 'renamed' }]);
  });

  it.each([
    ['a different state', (cookie: string) => ({ state: 'forged', cookie })],
    ['no state cookie', () => ({ state: 'forged', cookie: '' })],
    ['an unsigned cookie', () => ({ state: 'forged', cookie: 'devflow_oauth_state=forged' })],
  ])('rejects %s without calling GitHub', async (_name, forge) => {
    const app = buildApp();
    const { state, cookie } = forge((await start(app)).cookie);
    const res = await callback(app, { code: GOOD_CODE, state }, cookie).expect(302);

    expect(res.get('Location')).toContain('error=invalid_state');
    expect(refreshPair(res)).toBe('');
    expect(mock.calls).toEqual([]);
  });

  it('handles a denied consent and a bad code', async () => {
    const app = buildApp();
    const first = await start(app);
    const denied = await callback(
      app,
      { error: 'access_denied', state: first.state },
      first.cookie,
    );
    expect(denied.get('Location')).toContain('error=access_denied');

    const second = await start(app);
    const bad = await callback(app, { code: 'bad', state: second.state }, second.cookie);
    expect(bad.get('Location')).toContain('error=github_failed');
    expect(refreshPair(bad)).toBe('');
  });

  it('returns 404 when no OAuth app is configured', async () => {
    const app = createApp({ env: buildTestEnv(), logger: buildSilentLogger(), db: database.db });
    await request(app).get('/api/v1/auth/github/start').expect(404);
  });
});

describe('demo sign-in', () => {
  it('signs in as the demo maintainer and serves /me', async () => {
    const app = buildApp();
    const session = (await post(app, 'demo').expect(200)).body as Session;

    const res = await me(app, session.accessToken).expect(200);
    expect(res.body).toMatchObject({ login: 'demo-maintainer', isDemo: true });
  });

  it('is hidden when DEMO_MODE is off', async () => {
    await post(buildApp({ DEMO_MODE: false }), 'demo').expect(404);
  });

  it('is rate limited', async () => {
    const app = buildApp();
    for (let i = 0; i < 30; i += 1) await post(app, 'demo').expect(200);
    await post(app, 'demo').expect(429);
  });
});

describe('sessions', () => {
  it('stores only a hash of the refresh token', async () => {
    const res = await post(buildApp(), 'demo');
    const token = refreshPair(res).split('=')[1];
    const { rows } = await database.pool.query<{ token_hash: string }>(
      'select token_hash from refresh_tokens',
    );
    expect(rows[0]?.token_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(rows[0]?.token_hash).not.toBe(token);
  });

  it('rotates, and reusing a spent token ends the whole session', async () => {
    const app = buildApp();
    const first = refreshPair(await post(app, 'demo'));
    const second = refreshPair(await post(app, 'refresh', first).expect(200));
    expect(second).not.toBe(first);

    await post(app, 'refresh', first).expect(401);
    await post(app, 'refresh', second).expect(401);
  });

  it('lets only one of two concurrent refreshes succeed', async () => {
    const app = buildApp();
    const cookie = refreshPair(await post(app, 'demo'));

    const results = await Promise.all([post(app, 'refresh', cookie), post(app, 'refresh', cookie)]);
    expect(results.map((res) => res.status).sort()).toEqual([200, 401]);
  });

  it('rejects an expired refresh token', async () => {
    const app = buildApp();
    const cookie = refreshPair(await post(app, 'demo'));
    await database.pool.query("update refresh_tokens set expires_at = now() - interval '1 second'");
    await post(app, 'refresh', cookie).expect(401);
  });

  it('revokes the session on logout', async () => {
    const app = buildApp();
    const cookie = refreshPair(await post(app, 'demo'));
    await post(app, 'logout', cookie).expect(204);
    await post(app, 'refresh', cookie).expect(401);
  });

  it.each(['demo', 'refresh', 'logout'])('requires the custom header on %s', async (path) => {
    await request(buildApp()).post(`/api/v1/auth/${path}`).expect(403);
  });

  it('rejects missing, forged and expired access tokens', async () => {
    const app = buildApp();
    const { user } = (await post(app, 'demo')).body as Session;
    const options = { issuer: 'devflow', audience: 'devflow-web', subject: user.id };

    await request(app).get('/api/v1/auth/me').expect(401);
    await me(app, jwt.sign({}, 'x'.repeat(32), options)).expect(401);
    const expired = jwt.sign(
      { exp: Math.floor(Date.now() / 1000) - 10 },
      buildTestEnv().JWT_ACCESS_SECRET,
      options,
    );
    await me(app, expired).expect(401);
  });
});
