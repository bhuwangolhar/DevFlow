/**
 * Only the sign-in routes act on a cookie, which a browser attaches by itself. They also
 * require a custom header, which another site cannot send without passing CORS.
 */
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { seedDatabase } from '../db/seeds/seed-database';
import { createTestDatabase } from '../test/database';
import { createSecurityFixtures, fill } from './fixtures';
import { ROUTE_POLICY } from './route-policy';

const database = createTestDatabase();
beforeEach(() => database.reset());
afterAll(() => database.close());

async function signIn() {
  await seedDatabase(database.db);
  const fx = await createSecurityFixtures(database.db, { DEMO_MODE: true });
  const res = await request(fx.app)
    .post('/api/v1/auth/demo')
    .set('X-Requested-With', 'devflow-web')
    .expect(200);
  const cookie = res.headers['set-cookie'] as unknown as string[];
  return { fx, cookie };
}

describe('CSRF', () => {
  it('sets a cookie scripts cannot read and other sites cannot send', async () => {
    const { cookie } = await signIn();
    expect(cookie.join()).toMatch(/HttpOnly/);
    expect(cookie.join()).toMatch(/SameSite=Strict/);
    expect(cookie.join()).toMatch(/Path=\/api\/v1\/auth/);
  });

  it.each(['demo', 'refresh', 'logout'])('%s needs the custom header', async (route) => {
    const { fx, cookie } = await signIn();
    await request(fx.app).post(`/api/v1/auth/${route}`).set('Cookie', cookie).expect(403);
    // The refused request changed nothing: the session still works.
    await request(fx.app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookie)
      .set('X-Requested-With', 'devflow-web')
      .expect(200);
  });

  it('never lets the cookie alone change anything else', async () => {
    const { fx, cookie } = await signIn();
    const writes = Object.entries(ROUTE_POLICY).filter(
      ([route, policy]) => policy.needs !== 'public' && !route.startsWith('GET '),
    );
    expect(writes.length).toBeGreaterThan(30);
    for (const [route] of writes) {
      const [method = '', path = ''] = route.split(' ');
      const res = await fx
        .call(method, fill(path, fx.project.id))
        .set('Cookie', cookie)
        .set('X-Requested-With', 'devflow-web');
      expect(res.status, route).toBe(401);
    }
  });
});
