import { and, desc, eq, getTableColumns, inArray, lt, sql } from 'drizzle-orm';
import type { DbExecutor } from '../../common/unit-of-work';
import { jobs } from './jobs.schema';

export type JobRow = typeof jobs.$inferSelect;

/** What a worker holds after a claim. `attempts` doubles as a fencing token. */
export interface Lease {
  id: string;
  workerId: string;
  attempts: number;
}

const released = { lockedAt: null, lockedBy: null };

/** Matches only while the caller still owns this exact attempt. */
const held = ({ id, workerId, attempts }: Lease) =>
  and(
    eq(jobs.id, id),
    eq(jobs.status, 'running'),
    eq(jobs.lockedBy, workerId),
    eq(jobs.attempts, attempts),
  );

export function createJobsRepository(db: DbExecutor) {
  return {
    async insert(input: {
      type: string;
      payload: unknown;
      maxAttempts: number;
      delayMs: number;
    }): Promise<string> {
      const { delayMs, ...values } = input;
      const rows = await db
        .insert(jobs)
        .values({
          ...values,
          runAt: sql`now() + ${delayMs} * interval '1 millisecond'`,
        })
        .returning({ id: jobs.id });
      const row = rows[0];
      if (!row) throw new Error('Insert returned no row');
      return row.id;
    },

    /**
     * SKIP LOCKED makes concurrent workers pass over a row another is claiming,
     * instead of waiting for it and then finding it taken.
     */
    async claim(workerId: string): Promise<JobRow | undefined> {
      const next = sql`(select ${jobs.id} from ${jobs}
        where ${jobs.status} = 'queued' and ${jobs.runAt} <= now()
        order by ${jobs.runAt}, ${jobs.id}
        for update skip locked limit 1)`;
      const rows = await db
        .update(jobs)
        .set({
          status: 'running',
          lockedAt: sql`now()`,
          lockedBy: workerId,
          attempts: sql`${jobs.attempts} + 1`,
        })
        .where(eq(jobs.id, next))
        .returning();
      return rows[0];
    },

    async finish(
      lease: Lease,
      status: 'succeeded' | 'failed' | 'dead',
      lastError: string | null,
    ): Promise<boolean> {
      const rows = await db
        .update(jobs)
        .set({ status, lastError, finishedAt: sql`now()`, ...released })
        .where(held(lease))
        .returning({ id: jobs.id });
      return rows.length > 0;
    },

    async requeue(lease: Lease, delayMs: number, lastError: string): Promise<boolean> {
      const rows = await db
        .update(jobs)
        .set({
          status: 'queued',
          runAt: sql`now() + ${delayMs} * interval '1 millisecond'`,
          lastError,
          ...released,
        })
        .where(held(lease))
        .returning({ id: jobs.id });
      return rows.length > 0;
    },

    /**
     * Gives a finished, unsuccessful job a fresh set of attempts. The count is not reset,
     * because it is what tells one claim from another.
     */
    async retry(id: string, extraAttempts: number): Promise<JobRow | undefined> {
      const rows = await db
        .update(jobs)
        .set({
          status: 'queued',
          runAt: sql`now()`,
          finishedAt: null,
          lastError: null,
          maxAttempts: sql`${jobs.attempts} + ${extraAttempts}`,
        })
        .where(and(eq(jobs.id, id), inArray(jobs.status, ['failed', 'dead'])))
        .returning();
      return rows[0];
    },

    async countByStatus(): Promise<Partial<Record<JobRow['status'], number>>> {
      const rows = await db
        .select({ status: jobs.status, count: sql<number>`count(*)::int` })
        .from(jobs)
        .groupBy(jobs.status);
      return Object.fromEntries(rows.map((row) => [row.status, row.count]));
    },

    /** Newest first. One row more than asked for tells whether there is another page. */
    list({
      status,
      before,
      limit,
    }: {
      status?: JobRow['status'] | undefined;
      before?: { createdAt: string; id: string } | undefined;
      limit: number;
    }) {
      return db
        .select({
          ...getTableColumns(jobs),
          // Microseconds, which a JS Date would drop, for an exact cursor.
          cursorAt: sql<string>`to_char(${jobs.createdAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
        })
        .from(jobs)
        .where(
          and(
            status ? eq(jobs.status, status) : undefined,
            before
              ? sql`(${jobs.createdAt}, ${jobs.id}) < (${before.createdAt}::timestamptz, ${before.id}::uuid)`
              : undefined,
          ),
        )
        .orderBy(desc(jobs.createdAt), desc(jobs.id))
        .limit(limit + 1);
    },

    /** Jobs whose worker died: back to the queue, or dead if that was the last attempt. */
    async reclaimStale(timeoutMs: number): Promise<JobRow[]> {
      const exhausted = sql`${jobs.attempts} >= ${jobs.maxAttempts}`;
      const rows = await db
        .update(jobs)
        .set({
          status: sql`case when ${exhausted} then 'dead' else 'queued' end`,
          finishedAt: sql`case when ${exhausted} then now() end`,
          runAt: sql`now()`,
          lastError: 'The worker stopped before finishing',
          ...released,
        })
        .where(
          and(
            eq(jobs.status, 'running'),
            lt(jobs.lockedAt, sql`now() - ${timeoutMs} * interval '1 millisecond'`),
          ),
        )
        .returning();
      return rows;
    },
  };
}
