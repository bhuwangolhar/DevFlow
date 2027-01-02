import { and, asc, desc, eq, gt, lt, sql } from 'drizzle-orm';
import type { DbExecutor, Transaction } from '../../common/unit-of-work';
import { events } from './events.schema';

export type EventRow = typeof events.$inferSelect;
export type NewEvent = typeof events.$inferInsert;

const EVENT_LOCK_NAMESPACE = 17;
export const EVENTS_CHANNEL = 'project_events';

export function createEventsRepository(db: DbExecutor) {
  return {
    async listAfter(projectId: string, after: number, limit: number): Promise<EventRow[]> {
      return db
        .select()
        .from(events)
        .where(and(eq(events.projectId, projectId), gt(events.id, after)))
        .orderBy(asc(events.id))
        .limit(limit);
    },

    async list(projectId: string, limit: number, before: number | undefined): Promise<EventRow[]> {
      return db
        .select()
        .from(events)
        .where(and(eq(events.projectId, projectId), before ? lt(events.id, before) : undefined))
        .orderBy(desc(events.id))
        .limit(limit + 1);
    },
  };
}

/**
 * Ids are handed out at insert but become visible at commit. Holding a per-project lock from
 * insert to commit keeps both orders the same, so a reader resuming from "id > N" (Step 19)
 * cannot miss a slower transaction that took a smaller id.
 */
export async function insertEventInOrder(
  tx: Transaction,
  event: NewEvent,
): Promise<Pick<EventRow, 'id' | 'createdAt'>> {
  await tx.execute(
    sql`select pg_advisory_xact_lock(${EVENT_LOCK_NAMESPACE}, hashtext(${event.projectId}))`,
  );
  const rows = await tx
    .insert(events)
    .values(event)
    .returning({ id: events.id, createdAt: events.createdAt });
  const row = rows[0];
  if (!row) throw new Error('Insert returned no row');
  // Postgres delivers this only if the transaction commits. Ids only: the limit is 8 KB.
  const payload = JSON.stringify({ projectId: event.projectId, id: row.id });
  await tx.execute(sql`select pg_notify(${EVENTS_CHANNEL}, ${payload})`);
  return row;
}
