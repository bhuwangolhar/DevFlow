import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { createdAt, id, updatedAt } from '../../common/db/columns';
import { events } from '../events/events.schema';
import { projects } from '../projects/projects.schema';
import { users } from '../users/users.schema';

export const webhookSubscriptions = pgTable(
  'webhook_subscriptions',
  {
    id: id(),
    projectId: uuid().notNull(),
    url: text().notNull(),
    secretEncrypted: text().notNull(),
    eventTypes: text().array().notNull(),
    isActive: boolean().notNull().default(true),
    createdBy: uuid().notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    primaryKey({ name: 'pk_webhook_subscriptions', columns: [table.id] }),
    foreignKey({
      name: 'fk_webhook_subscriptions_project_id',
      columns: [table.projectId],
      foreignColumns: [projects.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'fk_webhook_subscriptions_created_by',
      columns: [table.createdBy],
      foreignColumns: [users.id],
    }),
    index('idx_webhook_subscriptions_project_id').on(table.projectId),
    index('idx_webhook_subscriptions_created_by').on(table.createdBy),
    check('ck_webhook_subscriptions_event_types', sql`cardinality(${table.eventTypes}) > 0`),
  ],
);

export const webhookDeliveries = pgTable(
  'webhook_deliveries',
  {
    id: id(),
    subscriptionId: uuid().notNull(),
    eventId: bigint({ mode: 'number' }).notNull(),
    /** The body as it was when the event happened, so a later resend is identical. */
    payload: jsonb().notNull(),
    status: text({ enum: ['pending', 'succeeded', 'failed', 'dead'] })
      .notNull()
      .default('pending'),
    attempts: integer().notNull().default(0),
    /** The attempt count when the current round began, so a redelivery gets new retries. */
    retriesFrom: integer().notNull().default(0),
    nextAttemptAt: timestamp({ withTimezone: true }),
    responseStatus: integer(),
    responseSnippet: text(),
    durationMs: integer(),
    createdAt: createdAt(),
  },
  (table) => [
    primaryKey({ name: 'pk_webhook_deliveries', columns: [table.id] }),
    foreignKey({
      name: 'fk_webhook_deliveries_subscription_id',
      columns: [table.subscriptionId],
      foreignColumns: [webhookSubscriptions.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'fk_webhook_deliveries_event_id',
      columns: [table.eventId],
      foreignColumns: [events.id],
    }).onDelete('cascade'),
    // One delivery per event per webhook. Also serves the log, newest event first.
    unique('uq_webhook_deliveries_subscription_id_event_id').on(
      table.subscriptionId,
      table.eventId,
    ),
    index('idx_webhook_deliveries_event_id').on(table.eventId),
    check(
      'ck_webhook_deliveries_status',
      sql`${table.status} in ('pending', 'succeeded', 'failed', 'dead')`,
    ),
  ],
);
