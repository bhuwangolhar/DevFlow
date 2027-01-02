import type { Database } from '../db/client';
import { signAccessToken } from '../modules/auth/tokens';
import { createUsersService } from '../modules/users';
import { buildTestEnv } from './helpers';

let nextGitHubId = 1000;

/** A signed-in GitHub user, without going through OAuth. */
export async function createTestUser(db: Database, login: string) {
  nextGitHubId += 1;
  const user = await createUsersService(db).findOrCreateByGitHub({
    githubId: nextGitHubId,
    login,
    displayName: login,
    avatarUrl: null,
    email: `${login}@example.com`,
  });
  const token = signAccessToken(user.id, buildTestEnv().JWT_ACCESS_SECRET);
  return { ...user, auth: `Bearer ${token}` };
}

export function demoAuth(userId: string): string {
  return `Bearer ${signAccessToken(userId, buildTestEnv().JWT_ACCESS_SECRET)}`;
}
