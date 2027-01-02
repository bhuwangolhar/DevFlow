import { and, eq, gte, sql } from 'drizzle-orm';
import type { DbExecutor, Transaction } from '../../common/unit-of-work';
import { aiRuns } from './ai.schema';

export type AiRunRow = typeof aiRuns.$inferSelect;
export type AiRunKind = AiRunRow['kind'];
export type NewAiRun = Pick<
  AiRunRow,
  'projectId' | 'kind' | 'subjectId' | 'provider' | 'model' | 'promptVersion'
>;
export type AiRunResult = Pick<
  AiRunRow,
  'status' | 'inputTokens' | 'outputTokens' | 'latencyMs' | 'error'
>;

/** Makes reservations for one project and kind take turns until the transaction ends. */
export async function lockUsage(tx: Transaction, projectId: string, kind: AiRunKind) {
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${`ai:${kind}:${projectId}`}, 0))`,
  );
}

export function createAiRepository(db: DbExecutor) {
  return {
    /** Runs since midnight UTC by the database clock. Failed ones count: they cost too. */
    countToday(projectId: string, kind: AiRunKind): Promise<number> {
      return db.$count(
        aiRuns,
        and(
          eq(aiRuns.projectId, projectId),
          eq(aiRuns.kind, kind),
          gte(aiRuns.createdAt, sql`date_trunc('day', now(), 'UTC')`),
        ),
      );
    },

    async start(run: NewAiRun): Promise<string> {
      const rows = await db.insert(aiRuns).values(run).returning({ id: aiRuns.id });
      const row = rows[0];
      if (!row) throw new Error('Insert returned no row');
      return row.id;
    },

    async finish(id: string, result: AiRunResult): Promise<void> {
      await db.update(aiRuns).set(result).where(eq(aiRuns.id, id));
    },
  };
}
