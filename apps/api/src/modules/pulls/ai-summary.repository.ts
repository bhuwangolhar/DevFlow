import { and, desc, eq, isNotNull, lt, ne, or, sql } from 'drizzle-orm';
import type { DbExecutor } from '../../common/unit-of-work';
import { aiSummaries } from './pulls.schema';

export type AiSummaryRow = typeof aiSummaries.$inferSelect;
export type CompletedSummary = Pick<
  AiSummaryRow,
  'result' | 'aiRunId' | 'provider' | 'model' | 'omittedFiles'
>;

/** A request still pending after this long has lost its job, so it may be asked again. */
const ABANDONED_AFTER = sql`now() - interval '10 minutes'`;

const forHead = (pullRequestId: string, headSha: string) =>
  and(eq(aiSummaries.pullRequestId, pullRequestId), eq(aiSummaries.headSha, headSha));

export function createAiSummaryRepository(db: DbExecutor) {
  return {
    async find(pullRequestId: string, headSha: string): Promise<AiSummaryRow | undefined> {
      const rows = await db.select().from(aiSummaries).where(forHead(pullRequestId, headSha));
      return rows[0];
    },

    async latestWithResult(pullRequestId: string): Promise<AiSummaryRow | undefined> {
      const rows = await db
        .select()
        .from(aiSummaries)
        .where(and(eq(aiSummaries.pullRequestId, pullRequestId), isNotNull(aiSummaries.result)))
        .orderBy(desc(aiSummaries.generatedAt))
        .limit(1);
      return rows[0];
    },

    /**
     * Marks this head as wanting a summary. False means there is nothing to do: without
     * `force` a ready one is reused, and with it a request in progress is not repeated.
     */
    async request(pullRequestId: string, headSha: string, force: boolean): Promise<boolean> {
      const rows = await db
        .insert(aiSummaries)
        .values({ pullRequestId, headSha })
        .onConflictDoUpdate({
          target: [aiSummaries.pullRequestId, aiSummaries.headSha],
          set: { status: 'pending', error: null, updatedAt: sql`now()` },
          setWhere: force
            ? or(ne(aiSummaries.status, 'pending'), lt(aiSummaries.updatedAt, ABANDONED_AFTER))
            : ne(aiSummaries.status, 'ready'),
        })
        .returning({ headSha: aiSummaries.headSha });
      return rows.length > 0;
    },

    async complete(
      pullRequestId: string,
      headSha: string,
      summary: CompletedSummary,
    ): Promise<void> {
      await db
        .update(aiSummaries)
        .set({ ...summary, status: 'ready', error: null, generatedAt: sql`now()` })
        .where(and(forHead(pullRequestId, headSha), eq(aiSummaries.status, 'pending')));
    },

    async fail(pullRequestId: string, headSha: string, error: string): Promise<void> {
      await db
        .update(aiSummaries)
        .set({ status: 'failed', error })
        .where(and(forHead(pullRequestId, headSha), eq(aiSummaries.status, 'pending')));
    },
  };
}
