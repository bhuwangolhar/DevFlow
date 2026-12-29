import { randomUUID } from 'node:crypto';
import type { Session, User } from '@devflow/shared';
import { NotFoundError, UnauthorizedError } from '../../common/errors/app-error';
import { createUnitOfWork, type DbExecutor } from '../../common/unit-of-work';
import type { Database } from '../../db/client';
import { createUsersService, type GitHubUserInput } from '../users';
import { createAuthRepository } from './auth.repository';
import { hashToken, randomToken, signAccessToken } from './tokens';

export const REFRESH_TTL_DAYS = 30;
// Not the owner: anonymous visitors should not be able to remove members or delete things.
export const DEMO_LOGIN = 'demo-maintainer';

export interface IssuedSession extends Session {
  refreshToken: string;
}

export function createAuthService(db: Database, accessSecret: string) {
  const unitOfWork = createUnitOfWork(db);

  async function issue(tx: DbExecutor, user: User, familyId: string): Promise<IssuedSession> {
    const refreshToken = randomToken();
    await createAuthRepository(tx).insert({
      userId: user.id,
      familyId,
      tokenHash: hashToken(refreshToken),
      ttlDays: REFRESH_TTL_DAYS,
    });
    return { user, refreshToken, accessToken: signAccessToken(user.id, accessSecret) };
  }

  return {
    signInWithGitHub(profile: GitHubUserInput): Promise<IssuedSession> {
      return unitOfWork(async (tx) => {
        const user = await createUsersService(tx).findOrCreateByGitHub(profile);
        return issue(tx, user, randomUUID());
      });
    },

    signInAsDemo(): Promise<IssuedSession> {
      return unitOfWork(async (tx) => {
        const user = await createUsersService(tx).findDemoByLogin(DEMO_LOGIN);
        if (!user) throw new NotFoundError('Demo data is not seeded');
        return issue(tx, user, randomUUID());
      });
    },

    async refresh(refreshToken: string): Promise<IssuedSession> {
      const session = await unitOfWork(async (tx) => {
        const repository = createAuthRepository(tx);
        const tokenHash = hashToken(refreshToken);
        const claimed = await repository.claim(tokenHash);
        if (!claimed) {
          // A token that was already spent may have been stolen: end the whole session.
          const existing = await repository.lockByHash(tokenHash);
          if (existing?.revokedAt) await repository.revokeFamily(existing.familyId);
          // Return instead of throwing, which would roll the revocation back.
          return undefined;
        }
        const user = await createUsersService(tx).findById(claimed.userId);
        return user && issue(tx, user, claimed.familyId);
      });
      if (!session) throw new UnauthorizedError('Session expired, sign in again');
      return session;
    },

    async logout(refreshToken: string): Promise<void> {
      await unitOfWork(async (tx) => {
        const repository = createAuthRepository(tx);
        const existing = await repository.lockByHash(hashToken(refreshToken));
        if (existing) await repository.revokeFamily(existing.familyId);
      });
    },

    async currentUser(userId: string): Promise<User> {
      const user = await createUsersService(db).findById(userId);
      if (!user) throw new UnauthorizedError();
      return user;
    },
  };
}

export type AuthService = ReturnType<typeof createAuthService>;
