import type { IssuePriority } from '@devflow/shared';
import { and, asc, desc, eq, inArray, isNull, sql, type SQL } from 'drizzle-orm';
import type { Cursor } from '../../common/pagination';
import type { DbExecutor } from '../../common/unit-of-work';
import { issueLabels, issues } from './issues.schema';

export type IssueRow = typeof issues.$inferSelect;

export interface NewIssue {
  projectId: string;
  number: number;
  title: string;
  body: string;
  stateId: string;
  priority: IssuePriority;
  assigneeId: string | null;
  reporterId: string;
  boardRank: string;
}

export interface IssuePatch {
  title?: string | undefined;
  body?: string | undefined;
  priority?: IssuePriority | undefined;
  assigneeId?: string | null | undefined;
  stateId?: string | undefined;
  boardRank?: string | undefined;
  /** "now" closes with the database clock, "open" clears it, undefined leaves it. */
  closed?: 'now' | 'open' | undefined;
}

export interface IssueFilters {
  projectId: string;
  state?: string | undefined;
  label?: string | undefined;
  assignee?: string | undefined;
  q?: string | undefined;
  cursor?: Cursor | undefined;
  limit: number;
}

const byNumber = (projectId: string, number: number) =>
  and(eq(issues.projectId, projectId), eq(issues.number, number));

export function createIssuesRepository(db: DbExecutor) {
  return {
    async insert(input: NewIssue): Promise<IssueRow> {
      const rows = await db.insert(issues).values(input).returning();
      const row = rows[0];
      if (!row) throw new Error('Insert returned no row');
      return row;
    },

    async findByNumber(projectId: string, number: number): Promise<IssueRow | undefined> {
      const rows = await db.select().from(issues).where(byNumber(projectId, number));
      return rows[0];
    },

    async lockByNumber(projectId: string, number: number): Promise<IssueRow | undefined> {
      const rows = await db.select().from(issues).where(byNumber(projectId, number)).for('update');
      return rows[0];
    },

    async lastRank(projectId: string, stateId: string): Promise<string | null> {
      const rows = await db
        .select({ rank: issues.boardRank })
        .from(issues)
        .where(and(eq(issues.projectId, projectId), eq(issues.stateId, stateId)))
        .orderBy(desc(issues.boardRank))
        .limit(1);
      return rows[0]?.rank ?? null;
    },

    /** Ids and ranks of one column, in board order. */
    async column(projectId: string, stateId: string) {
      return db
        .select({ id: issues.id, rank: issues.boardRank })
        .from(issues)
        .where(and(eq(issues.projectId, projectId), eq(issues.stateId, stateId)))
        .orderBy(asc(issues.boardRank), asc(issues.id));
    },

    async setRank(issueId: string, boardRank: string): Promise<void> {
      await db.update(issues).set({ boardRank }).where(eq(issues.id, issueId));
    },

    async listColumn(projectId: string, stateId: string, limit: number): Promise<IssueRow[]> {
      return db
        .select()
        .from(issues)
        .where(and(eq(issues.projectId, projectId), eq(issues.stateId, stateId)))
        .orderBy(asc(issues.boardRank), asc(issues.id))
        .limit(limit);
    },

    async update(issueId: string, { closed, ...patch }: IssuePatch): Promise<IssueRow> {
      const rows = await db
        .update(issues)
        .set({
          ...patch,
          // Always set something, so a label-only change still advances updated_at.
          updatedAt: sql`now()`,
          ...(closed === 'now' && { closedAt: sql`now()` }),
          ...(closed === 'open' && { closedAt: null }),
        })
        .where(eq(issues.id, issueId))
        .returning();
      const row = rows[0];
      if (!row) throw new Error('Update returned no row');
      return row;
    },

    /** Returns one row more than the limit, so the caller knows whether a next page exists. */
    async list(filters: IssueFilters) {
      const { projectId, state, label, assignee, q, cursor, limit } = filters;
      const conditions: (SQL | undefined)[] = [
        eq(issues.projectId, projectId),
        state ? eq(issues.stateId, state) : undefined,
        label
          ? sql`exists (select 1 from ${issueLabels} where ${issueLabels.issueId} = ${issues.id} and ${issueLabels.labelId} = ${label})`
          : undefined,
        assignee === 'none' ? isNull(issues.assigneeId) : undefined,
        assignee && assignee !== 'none' ? eq(issues.assigneeId, assignee) : undefined,
        q ? sql`${issues.searchVector} @@ websearch_to_tsquery('english', ${q})` : undefined,
        cursor
          ? sql`(${issues.createdAt}, ${issues.id}) < (${cursor.createdAt}::timestamptz, ${cursor.id}::uuid)`
          : undefined,
      ];
      return db
        .select({
          issue: issues,
          cursorCreatedAt: sql<string>`to_char(${issues.createdAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
        })
        .from(issues)
        .where(and(...conditions))
        .orderBy(desc(issues.createdAt), desc(issues.id))
        .limit(limit + 1);
    },

    async setLabels(issueId: string, labelIds: string[]): Promise<void> {
      await db.delete(issueLabels).where(eq(issueLabels.issueId, issueId));
      if (labelIds.length > 0) {
        await db.insert(issueLabels).values(labelIds.map((labelId) => ({ issueId, labelId })));
      }
    },

    async listLabelLinks(issueIds: string[]) {
      if (issueIds.length === 0) return [];
      return db.select().from(issueLabels).where(inArray(issueLabels.issueId, issueIds));
    },
  };
}
