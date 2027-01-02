import { and, asc, eq, sql } from 'drizzle-orm';
import type { Cursor } from '../../common/pagination';
import type { DbExecutor } from '../../common/unit-of-work';
import { issueComments } from './issues.schema';

export type CommentRow = typeof issueComments.$inferSelect;

const inIssue = (issueId: string, commentId: string) =>
  and(eq(issueComments.issueId, issueId), eq(issueComments.id, commentId));

export function createCommentsRepository(db: DbExecutor) {
  return {
    async insert(input: { issueId: string; authorId: string; body: string }): Promise<CommentRow> {
      const rows = await db.insert(issueComments).values(input).returning();
      const row = rows[0];
      if (!row) throw new Error('Insert returned no row');
      return row;
    },

    /** Always scoped to the issue, so an id from elsewhere finds nothing. */
    async find(issueId: string, commentId: string): Promise<CommentRow | undefined> {
      const rows = await db.select().from(issueComments).where(inIssue(issueId, commentId));
      return rows[0];
    },

    async updateBody(issueId: string, commentId: string, body: string) {
      const rows = await db
        .update(issueComments)
        .set({ body, editedAt: sql`now()` })
        .where(inIssue(issueId, commentId))
        .returning();
      return rows[0];
    },

    async remove(issueId: string, commentId: string): Promise<void> {
      await db.delete(issueComments).where(inIssue(issueId, commentId));
    },

    /** Oldest first. Returns one row more than the limit to detect a next page. */
    async list(issueId: string, limit: number, cursor: Cursor | undefined) {
      return db
        .select({
          comment: issueComments,
          cursorCreatedAt: sql<string>`to_char(${issueComments.createdAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
        })
        .from(issueComments)
        .where(
          and(
            eq(issueComments.issueId, issueId),
            cursor
              ? sql`(${issueComments.createdAt}, ${issueComments.id}) > (${cursor.createdAt}::timestamptz, ${cursor.id}::uuid)`
              : undefined,
          ),
        )
        .orderBy(asc(issueComments.createdAt), asc(issueComments.id))
        .limit(limit + 1);
    },
  };
}
