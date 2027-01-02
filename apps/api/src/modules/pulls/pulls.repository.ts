import type { DiffFile } from '@devflow/shared';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import type { Cursor } from '../../common/pagination';
import type { DbExecutor } from '../../common/unit-of-work';
import { pullRequestFiles, pullRequests } from './pulls.schema';

export type PullRow = typeof pullRequests.$inferSelect;
export type NewPull = typeof pullRequests.$inferInsert;

const byNumber = (projectId: string, number: number) =>
  and(eq(pullRequests.projectId, projectId), eq(pullRequests.number, number));

export function createPullsRepository(db: DbExecutor) {
  return {
    async insert(input: NewPull): Promise<PullRow> {
      const rows = await db.insert(pullRequests).values(input).returning();
      const row = rows[0];
      if (!row) throw new Error('Insert returned no row');
      return row;
    },

    async findById(id: string): Promise<PullRow | undefined> {
      const rows = await db.select().from(pullRequests).where(eq(pullRequests.id, id));
      return rows[0];
    },

    async findByNumber(projectId: string, number: number): Promise<PullRow | undefined> {
      const rows = await db.select().from(pullRequests).where(byNumber(projectId, number));
      return rows[0];
    },

    async lockByNumber(projectId: string, number: number): Promise<PullRow | undefined> {
      const rows = await db
        .select()
        .from(pullRequests)
        .where(byNumber(projectId, number))
        .for('update');
      return rows[0];
    },

    /** Times come from the database clock. */
    async markMerged(pullId: string, userId: string): Promise<PullRow> {
      const rows = await db
        .update(pullRequests)
        .set({ status: 'merged', mergedAt: sql`now()`, mergedBy: userId })
        .where(eq(pullRequests.id, pullId))
        .returning();
      const row = rows[0];
      if (!row) throw new Error('Update returned no row');
      return row;
    },

    async markClosed(pullId: string): Promise<PullRow> {
      const rows = await db
        .update(pullRequests)
        .set({ status: 'closed', closedAt: sql`now()` })
        .where(eq(pullRequests.id, pullId))
        .returning();
      const row = rows[0];
      if (!row) throw new Error('Update returned no row');
      return row;
    },

    async update(pullId: string, patch: Partial<NewPull>): Promise<PullRow> {
      const rows = await db
        .update(pullRequests)
        .set(patch)
        .where(eq(pullRequests.id, pullId))
        .returning();
      const row = rows[0];
      if (!row) throw new Error('Update returned no row');
      return row;
    },

    /** Newest first. Returns one row more than the limit to detect a next page. */
    async list(
      projectId: string,
      status: PullRow['status'] | undefined,
      limit: number,
      cursor: Cursor | undefined,
    ) {
      return db
        .select({
          pull: pullRequests,
          cursorCreatedAt: sql<string>`to_char(${pullRequests.createdAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
        })
        .from(pullRequests)
        .where(
          and(
            eq(pullRequests.projectId, projectId),
            status ? eq(pullRequests.status, status) : undefined,
            cursor
              ? sql`(${pullRequests.createdAt}, ${pullRequests.id}) < (${cursor.createdAt}::timestamptz, ${cursor.id}::uuid)`
              : undefined,
          ),
        )
        .orderBy(desc(pullRequests.createdAt), desc(pullRequests.id))
        .limit(limit + 1);
    },

    async replaceFiles(pullId: string, files: DiffFile[]): Promise<void> {
      await db.delete(pullRequestFiles).where(eq(pullRequestFiles.pullRequestId, pullId));
      await db
        .insert(pullRequestFiles)
        .values(files.map((file) => ({ pullRequestId: pullId, ...file })));
    },

    async listFiles(pullId: string) {
      return db
        .select()
        .from(pullRequestFiles)
        .where(eq(pullRequestFiles.pullRequestId, pullId))
        .orderBy(asc(pullRequestFiles.path));
    },

    async stats(pullIds: string[]) {
      if (pullIds.length === 0) return [];
      return db
        .select({
          pullRequestId: pullRequestFiles.pullRequestId,
          files: sql<number>`count(*)::int`,
          additions: sql<number>`sum(${pullRequestFiles.additions})::int`,
          deletions: sql<number>`sum(${pullRequestFiles.deletions})::int`,
        })
        .from(pullRequestFiles)
        .where(inArray(pullRequestFiles.pullRequestId, pullIds))
        .groupBy(pullRequestFiles.pullRequestId);
    },
  };
}
