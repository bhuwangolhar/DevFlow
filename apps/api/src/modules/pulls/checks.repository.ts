import { and, asc, eq } from 'drizzle-orm';
import type { DbExecutor } from '../../common/unit-of-work';
import { checkRuns } from './pulls.schema';

export type CheckRow = typeof checkRuns.$inferSelect;
export type NewCheck = typeof checkRuns.$inferInsert;

export function createChecksRepository(db: DbExecutor) {
  return {
    async find(pullId: string, headSha: string, name: string): Promise<CheckRow | undefined> {
      const rows = await db
        .select()
        .from(checkRuns)
        .where(
          and(
            eq(checkRuns.pullRequestId, pullId),
            eq(checkRuns.headSha, headSha),
            eq(checkRuns.name, name),
          ),
        );
      return rows[0];
    },

    /** One row per (pull request, head, name): reporting again updates it. */
    async upsert(input: NewCheck): Promise<CheckRow> {
      const { status, conclusion, summary, detailsUrl, createdByTokenId } = input;
      const rows = await db
        .insert(checkRuns)
        .values(input)
        .onConflictDoUpdate({
          target: [checkRuns.pullRequestId, checkRuns.headSha, checkRuns.name],
          set: { status, conclusion, summary, detailsUrl, createdByTokenId },
        })
        .returning();
      const row = rows[0];
      if (!row) throw new Error('Upsert returned no row');
      return row;
    },

    async count(pullId: string): Promise<number> {
      return db.$count(checkRuns, eq(checkRuns.pullRequestId, pullId));
    },

    async listForHead(pullId: string, headSha: string): Promise<CheckRow[]> {
      return db
        .select()
        .from(checkRuns)
        .where(and(eq(checkRuns.pullRequestId, pullId), eq(checkRuns.headSha, headSha)))
        .orderBy(asc(checkRuns.name));
    },
  };
}
