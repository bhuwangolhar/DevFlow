import { and, arrayContains, asc, desc, eq, lt, sql } from 'drizzle-orm';
import type { DbExecutor } from '../../common/unit-of-work';
import { webhookDeliveries, webhookSubscriptions } from './webhooks.schema';

export type SubscriptionRow = typeof webhookSubscriptions.$inferSelect;
export type DeliveryRow = typeof webhookDeliveries.$inferSelect;
export type NewSubscription = typeof webhookSubscriptions.$inferInsert;
export type SubscriptionPatch = Partial<Pick<SubscriptionRow, 'url' | 'eventTypes' | 'isActive'>>;

export interface AttemptOutcome {
  status: 'succeeded' | 'failed';
  responseStatus: number | null;
  responseSnippet: string | null;
  durationMs: number | null;
}

/** Every read and write by id also names the project, so another project's id finds nothing. */
const inProject = (projectId: string, id: string) =>
  and(eq(webhookSubscriptions.projectId, projectId), eq(webhookSubscriptions.id, id));

export function createWebhooksRepository(db: DbExecutor) {
  return {
    list(projectId: string): Promise<SubscriptionRow[]> {
      return db
        .select()
        .from(webhookSubscriptions)
        .where(eq(webhookSubscriptions.projectId, projectId))
        .orderBy(asc(webhookSubscriptions.createdAt), asc(webhookSubscriptions.id));
    },

    async find(projectId: string, id: string): Promise<SubscriptionRow | undefined> {
      const rows = await db.select().from(webhookSubscriptions).where(inProject(projectId, id));
      return rows[0];
    },

    async insert(input: NewSubscription): Promise<SubscriptionRow> {
      const rows = await db.insert(webhookSubscriptions).values(input).returning();
      const row = rows[0];
      if (!row) throw new Error('Insert returned no row');
      return row;
    },

    async update(
      projectId: string,
      id: string,
      patch: SubscriptionPatch,
    ): Promise<SubscriptionRow | undefined> {
      const rows = await db
        .update(webhookSubscriptions)
        .set(patch)
        .where(inProject(projectId, id))
        .returning();
      return rows[0];
    },

    async delete(projectId: string, id: string): Promise<boolean> {
      const rows = await db
        .delete(webhookSubscriptions)
        .where(inProject(projectId, id))
        .returning({ id: webhookSubscriptions.id });
      return rows.length > 0;
    },

    async listSubscribedIds(projectId: string, eventType: string): Promise<string[]> {
      const rows = await db
        .select({ id: webhookSubscriptions.id })
        .from(webhookSubscriptions)
        .where(
          and(
            eq(webhookSubscriptions.projectId, projectId),
            eq(webhookSubscriptions.isActive, true),
            arrayContains(webhookSubscriptions.eventTypes, [eventType]),
          ),
        );
      return rows.map((row) => row.id);
    },

    async insertDeliveries(
      subscriptionIds: string[],
      eventId: number,
      payload: unknown,
    ): Promise<string[]> {
      const rows = await db
        .insert(webhookDeliveries)
        .values(subscriptionIds.map((subscriptionId) => ({ subscriptionId, eventId, payload })))
        .returning({ id: webhookDeliveries.id });
      return rows.map((row) => row.id);
    },

    async findForSending(
      deliveryId: string,
    ): Promise<{ delivery: DeliveryRow; subscription: SubscriptionRow } | undefined> {
      const rows = await db
        .select({ delivery: webhookDeliveries, subscription: webhookSubscriptions })
        .from(webhookDeliveries)
        .innerJoin(
          webhookSubscriptions,
          eq(webhookSubscriptions.id, webhookDeliveries.subscriptionId),
        )
        .where(eq(webhookDeliveries.id, deliveryId));
      return rows[0];
    },

    /** Only a pending delivery changes, so a second run of the same job cannot rewrite history. */
    async recordAttempt(deliveryId: string, outcome: AttemptOutcome): Promise<void> {
      await db
        .update(webhookDeliveries)
        .set({ ...outcome, attempts: sql`${webhookDeliveries.attempts} + 1` })
        .where(and(eq(webhookDeliveries.id, deliveryId), eq(webhookDeliveries.status, 'pending')));
    },

    listDeliveries(
      subscriptionId: string,
      limit: number,
      before: number | undefined,
    ): Promise<DeliveryRow[]> {
      return db
        .select()
        .from(webhookDeliveries)
        .where(
          and(
            eq(webhookDeliveries.subscriptionId, subscriptionId),
            before ? lt(webhookDeliveries.eventId, before) : undefined,
          ),
        )
        .orderBy(desc(webhookDeliveries.eventId))
        .limit(limit + 1);
    },
  };
}
