import { PROJECT_ROLES, TOKEN_SCOPES, type ProjectRole, type TokenScope } from '@devflow/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDatabase } from '../test/database';
import { createTestUser } from '../test/users';
import { listRoutes } from '../test/route-inventory';
import { createSecurityFixtures, fill } from './fixtures';
import { ROUTE_POLICY, type Policy } from './route-policy';

const database = createTestDatabase();
let fx: Awaited<ReturnType<typeof createSecurityFixtures>>;
const people = {} as Record<ProjectRole | 'outsider', { auth: string }>;
const tokens = {} as { all: string; outsider: string };

beforeAll(async () => {
  await database.reset();
  fx = await createSecurityFixtures(database.db);
  people.owner = fx.owner;
  for (const role of ['maintainer', 'contributor', 'viewer'] as const) {
    people[role] = await fx.member(role, role);
  }
  people.outsider = await createTestUser(database.db, 'outsider');
  tokens.all = await fx.token(fx.owner.auth);
  tokens.outsider = await fx.token(people.outsider.auth);
});
afterAll(() => database.close());

/** From weakest to strongest. */
const LADDER: readonly ProjectRole[] = ['viewer', 'contributor', 'maintainer', 'owner'];

const routes = Object.entries(ROUTE_POLICY).map(([route, policy]) => {
  const [method = '', path = ''] = route.split(' ');
  return { route, method, path, policy };
});
const protectedRoutes = routes.filter(({ policy }) => policy.needs !== 'public');
const isProject = (policy: Policy): policy is Policy & { needs: ProjectRole } =>
  policy.needs !== 'public' && policy.needs !== 'user' && policy.needs !== 'admin';
const projectRoutes = routes.filter(({ policy }) => isProject(policy));

interface ErrorBody {
  error?: { message?: string };
}

describe('route inventory', () => {
  it('has a rule for every route the app registers, and no stale ones', () => {
    const real = listRoutes(fx.build).map(({ method, path }) => `${method} ${path}`);
    expect([...new Set(real)].sort()).toEqual(Object.keys(ROUTE_POLICY).sort());
    expect(PROJECT_ROLES).toHaveLength(LADDER.length);
  });
});

describe('without credentials', () => {
  it.each(protectedRoutes)('$route answers 401', async ({ method, path }) => {
    await fx.call(method, fill(path, fx.project.id)).expect(401);
  });
});

describe('a user who is not a member', () => {
  it.each(projectRoutes)('$route answers 404', async ({ method, path, policy }) => {
    const auth = policy.tokenOnly ? tokens.outsider : people.outsider.auth;
    // 404, not 403: an outsider must not learn that the project exists.
    await fx.call(method, fill(path, fx.project.id), auth).expect(404);
  });
});

describe('project roles', () => {
  it.each(projectRoutes)('$route enforces its minimum', async ({ method, path, policy }) => {
    if (!isProject(policy) || policy.tokenOnly) return;
    const minimum = LADDER.indexOf(policy.needs);
    const url = fill(path, fx.project.id);

    for (const role of LADDER.slice(0, minimum)) {
      const res = await fx.call(method, url, people[role].auth);
      expect(res.status, role).toBe(403);
    }
    // The weakest allowed role gets past the guard. The request may still be invalid.
    const res = await fx.call(method, url, people[policy.needs].auth);
    expect([401, 403]).not.toContain(res.status);
    expect((res.body as ErrorBody).error?.message).not.toBe('Project not found');
  });
});

describe('admin routes', () => {
  it.each(routes.filter(({ policy }) => policy.needs === 'admin'))(
    '$route is hidden from everyone else, project owners included',
    async ({ method, path }) => {
      await fx.call(method, fill(path, fx.project.id), fx.owner.auth).expect(404);
    },
  );
});

describe('API tokens', () => {
  const sessionOnly = protectedRoutes.filter(({ policy }) => !policy.scope);
  const scoped = protectedRoutes.filter(({ policy }) => policy.scope);

  it.each(sessionOnly)('$route refuses any token', async ({ method, path }) => {
    await fx.call(method, fill(path, fx.project.id), tokens.all).expect(401);
  });

  // One token per set of scopes: creating tokens is rate limited.
  const cache = new Map<string, Promise<string>>();
  const tokenWith = (scopes: readonly TokenScope[]) => {
    const key = scopes.join();
    const made = cache.get(key) ?? fx.token(fx.owner.auth, scopes);
    cache.set(key, made);
    return made;
  };

  it.each(scoped)('$route needs its own scope', async ({ method, path, policy }) => {
    const others = TOKEN_SCOPES.filter((scope) => scope !== policy.scope);
    const url = fill(path, fx.project.id);
    await fx.call(method, url, await tokenWith(others)).expect(403);

    const res = await fx.call(method, url, await tokenWith([policy.scope!]));
    expect([401, 403]).not.toContain(res.status);
  });

  it('cannot use a session where a token is required', async () => {
    const url = `/api/v1/projects/${fx.project.id}/pulls/1/checks`;
    await fx.call('POST', url, fx.owner.auth).expect(401);
  });
});
