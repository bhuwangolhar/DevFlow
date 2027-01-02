import { and, cosineDistance, eq, ne, sql } from 'drizzle-orm';
import type { DbExecutor, Transaction } from '../../common/unit-of-work';
import { issueEmbeddings, issues } from './issues.schema';

export type EmbeddingRow = typeof issueEmbeddings.$inferSelect;

export function createEmbeddingsRepository(db: DbExecutor) {
  return {
    async findText(issueId: string) {
      const rows = await db
        .select({ projectId: issues.projectId, title: issues.title, body: issues.body })
        .from(issues)
        .where(eq(issues.id, issueId));
      return rows[0];
    },

    /** Holds off edits to the issue until the transaction ends. */
    async lockText(issueId: string) {
      const rows = await db
        .select({ title: issues.title, body: issues.body })
        .from(issues)
        .where(eq(issues.id, issueId))
        .for('share');
      return rows[0];
    },

    async find(issueId: string): Promise<EmbeddingRow | undefined> {
      const rows = await db
        .select()
        .from(issueEmbeddings)
        .where(eq(issueEmbeddings.issueId, issueId));
      return rows[0];
    },

    async upsert(
      row: Pick<EmbeddingRow, 'issueId' | 'embedding' | 'model' | 'contentHash'>,
    ): Promise<void> {
      const { embedding, model, contentHash } = row;
      await db.insert(issueEmbeddings).values(row).onConflictDoUpdate({
        target: issueEmbeddings.issueId,
        set: { embedding, model, contentHash },
      });
    },
  };
}

/**
 * Nearest issues of one project by cosine distance. An HNSW index returns its nearest
 * rows before the project filter applies, so without iterative scan a small project in a
 * large table could get nothing back. `set local` needs the transaction.
 */
export async function findNearest(
  tx: Transaction,
  query: { projectId: string; model: string; vector: number[]; excludeId?: string },
  limit = 5,
) {
  await tx.execute(sql`set local hnsw.iterative_scan = strict_order`);
  const distance = cosineDistance(issueEmbeddings.embedding, query.vector);
  return tx
    .select({
      number: issues.number,
      title: issues.title,
      closedAt: issues.closedAt,
      distance: sql<number>`${distance}`.mapWith(Number),
    })
    .from(issueEmbeddings)
    .innerJoin(issues, eq(issues.id, issueEmbeddings.issueId))
    .where(
      and(
        eq(issues.projectId, query.projectId),
        eq(issueEmbeddings.model, query.model),
        query.excludeId ? ne(issues.id, query.excludeId) : undefined,
      ),
    )
    .orderBy(distance)
    .limit(limit);
}
