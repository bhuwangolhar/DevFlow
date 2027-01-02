import { TOKEN_SCOPES, type Project, type TokenScope } from '@devflow/shared';
import request from 'supertest';
import { createApp } from '../app';
import type { Env } from '../config/env';
import type { Database } from '../db/client';
import { buildSilentLogger, buildTestEnv } from '../test/helpers';
import { createTestUser } from '../test/users';

export const NO_SUCH_ID = '00000000-0000-4000-8000-000000000000';

export async function createSecurityFixtures(db: Database, overrides: Partial<Env> = {}) {
  const env = buildTestEnv(overrides);
  const build = () => createApp({ env, logger: buildSilentLogger(), db });
  const app = build();

  const call = (method: string, path: string, auth?: string) => {
    const verb = method.toLowerCase() as 'get' | 'post' | 'put' | 'patch' | 'delete';
    const test = request(app)[verb](path);
    return auth ? test.set('Authorization', auth) : test;
  };

  const owner = await createTestUser(db, 'owner');
  const createProject = async (auth: string, slug: string) =>
    (await call('POST', '/api/v1/projects', auth).send({ name: slug, slug }).expect(201))
      .body as Project;
  const project = await createProject(owner.auth, 'alpha');

  const member = async (login: string, role: string) => {
    const user = await createTestUser(db, login);
    await call('POST', `/api/v1/projects/${project.id}/members`, owner.auth)
      .send({ login, role })
      .expect(201);
    return user;
  };

  /** A real API token belonging to `auth`'s user. */
  const token = async (auth: string, scopes: readonly TokenScope[] = TOKEN_SCOPES) => {
    const res = await call('POST', '/api/v1/me/tokens', auth)
      .send({ name: 'test', scopes })
      .expect(201);
    return `Bearer ${(res.body as { token: string }).token}`;
  };

  return { app, build, call, owner, project, createProject, member, token };
}

export const fill = (path: string, projectId: string): string =>
  path.replace(':projectId', projectId).replace(':number', '1').replace(/:\w+/g, NO_SUCH_ID);
