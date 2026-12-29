import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import type { DbExecutor } from '../../common/unit-of-work';
import { refreshTokens } from './auth.schema';

export function createAuthRepository(db: DbExecutor) {
  return {
    /** Expiry comes from the database clock. */
    async insert(token: { userId: string; familyId: string; tokenHash: string; ttlDays: number }) {
      const { ttlDays, ...values } = token;
      await db.insert(refreshTokens).values({
        ...values,
        expiresAt: sql`now() + make_interval(days => ${ttlDays})`,
      });
    },

    /** Atomically spends a live token: of two concurrent callers only one gets the row. */
    async claim(tokenHash: string) {
      const rows = await db
        .update(refreshTokens)
        .set({ revokedAt: sql`now()` })
        .where(
          and(
            eq(refreshTokens.tokenHash, tokenHash),
            isNull(refreshTokens.revokedAt),
            gt(refreshTokens.expiresAt, sql`now()`),
          ),
        )
        .returning();
      return rows[0];
    },

    /** Locks the row, so a rotation in progress finishes before the caller continues. */
    async lockByHash(tokenHash: string) {
      const rows = await db
        .select()
        .from(refreshTokens)
        .where(eq(refreshTokens.tokenHash, tokenHash))
        .for('update');
      return rows[0];
    },

    async revokeFamily(familyId: string): Promise<void> {
      await db
        .update(refreshTokens)
        .set({ revokedAt: sql`now()` })
        .where(and(eq(refreshTokens.familyId, familyId), isNull(refreshTokens.revokedAt)));
    },
  };
}
