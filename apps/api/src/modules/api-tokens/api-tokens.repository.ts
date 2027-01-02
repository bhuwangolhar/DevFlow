import { and, count, desc, eq, gt, isNull, sql } from 'drizzle-orm';
import type { DbExecutor } from '../../common/unit-of-work';
import { apiTokens } from './api-tokens.schema';

export type ApiTokenRow = typeof apiTokens.$inferSelect;

const active = and(isNull(apiTokens.revokedAt), gt(apiTokens.expiresAt, sql`now()`));

export function createApiTokensRepository(db: DbExecutor) {
  return {
    async insert(input: {
      userId: string;
      name: string;
      tokenPrefix: string;
      tokenHash: string;
      scopes: string[];
      expiresInDays: number;
    }): Promise<ApiTokenRow> {
      const { expiresInDays, ...values } = input;
      const rows = await db
        .insert(apiTokens)
        .values({ ...values, expiresAt: sql`now() + make_interval(days => ${expiresInDays})` })
        .returning();
      const row = rows[0];
      if (!row) throw new Error('Insert returned no row');
      return row;
    },

    async listActive(userId: string): Promise<ApiTokenRow[]> {
      return db
        .select()
        .from(apiTokens)
        .where(and(eq(apiTokens.userId, userId), active))
        .orderBy(desc(apiTokens.createdAt));
    },

    async countActive(userId: string): Promise<number> {
      const rows = await db
        .select({ n: count() })
        .from(apiTokens)
        .where(and(eq(apiTokens.userId, userId), active));
      return rows[0]?.n ?? 0;
    },

    /** Returns false for someone else's token, so ids cannot be probed. */
    async revoke(userId: string, tokenId: string): Promise<boolean> {
      const rows = await db
        .update(apiTokens)
        .set({ revokedAt: sql`now()` })
        .where(and(eq(apiTokens.id, tokenId), eq(apiTokens.userId, userId), active))
        .returning({ id: apiTokens.id });
      return rows.length > 0;
    },

    async findActiveByHash(tokenHash: string): Promise<ApiTokenRow | undefined> {
      const rows = await db
        .select()
        .from(apiTokens)
        .where(and(eq(apiTokens.tokenHash, tokenHash), active));
      return rows[0];
    },

    /** At most one write a minute, however often the token is used. */
    async touch(tokenId: string): Promise<void> {
      await db
        .update(apiTokens)
        .set({ lastUsedAt: sql`now()` })
        .where(
          and(
            eq(apiTokens.id, tokenId),
            sql`(${apiTokens.lastUsedAt} is null or ${apiTokens.lastUsedAt} < now() - interval '1 minute')`,
          ),
        );
    },
  };
}
