import { and, asc, eq, ne, sql } from 'drizzle-orm';
import type { DbExecutor } from '../../common/unit-of-work';
import { prComments, prReviews, pullRequestFiles } from './pulls.schema';

export type ReviewRow = typeof prReviews.$inferSelect;
export type CommentRow = typeof prComments.$inferSelect;

const inPull = (pullId: string, commentId: string) =>
  and(eq(prComments.pullRequestId, pullId), eq(prComments.id, commentId));

export function createReviewsRepository(db: DbExecutor) {
  return {
    async insertReview(input: typeof prReviews.$inferInsert): Promise<ReviewRow> {
      const rows = await db.insert(prReviews).values(input).returning();
      const row = rows[0];
      if (!row) throw new Error('Insert returned no row');
      return row;
    },

    /** Oldest first. */
    async listReviews(pullId: string): Promise<ReviewRow[]> {
      return db
        .select()
        .from(prReviews)
        .where(eq(prReviews.pullRequestId, pullId))
        .orderBy(asc(prReviews.submittedAt), asc(prReviews.id));
    },

    /** Approvals of any earlier head stop counting, for good. */
    async dismissStaleApprovals(pullId: string, headSha: string): Promise<void> {
      await db
        .update(prReviews)
        .set({ state: 'dismissed' })
        .where(
          and(
            eq(prReviews.pullRequestId, pullId),
            eq(prReviews.state, 'approved'),
            ne(prReviews.headSha, headSha),
          ),
        );
    },

    async insertComment(input: typeof prComments.$inferInsert): Promise<CommentRow> {
      const rows = await db.insert(prComments).values(input).returning();
      const row = rows[0];
      if (!row) throw new Error('Insert returned no row');
      return row;
    },

    async findComment(pullId: string, commentId: string): Promise<CommentRow | undefined> {
      const rows = await db.select().from(prComments).where(inPull(pullId, commentId));
      return rows[0];
    },

    async listComments(pullId: string): Promise<CommentRow[]> {
      return db
        .select()
        .from(prComments)
        .where(eq(prComments.pullRequestId, pullId))
        .orderBy(asc(prComments.createdAt), asc(prComments.id))
        .limit(1000);
    },

    async countComments(pullId: string): Promise<number> {
      return db.$count(prComments, eq(prComments.pullRequestId, pullId));
    },

    /** Returns undefined when the comment is not a thread of this pull request. */
    async setResolved(pullId: string, commentId: string, resolved: boolean) {
      const rows = await db
        .update(prComments)
        .set({ resolvedAt: resolved ? sql`now()` : null })
        .where(and(inPull(pullId, commentId), sql`${prComments.parentId} is null`))
        .returning();
      return rows[0];
    },

    async findPatch(pullId: string, path: string): Promise<string | undefined> {
      const rows = await db
        .select({ patch: pullRequestFiles.patch })
        .from(pullRequestFiles)
        .where(and(eq(pullRequestFiles.pullRequestId, pullId), eq(pullRequestFiles.path, path)));
      return rows[0]?.patch;
    },
  };
}
