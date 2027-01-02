import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';
import { createdAt, id } from '../../common/db/columns';

export const JOB_STATUSES = ['queued', 'running', 'succeeded', 'failed', 'dead'] as const;

export const jobs = pgTable(
  'jobs',
  {
    id: id(),
    type: text().notNull(),
    payload: jsonb().notNull(),
    status: text({ enum: JOB_STATUSES }).notNull().default('queued'),
    runAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    attempts: integer().notNull().default(0),
    maxAttempts: integer().notNull(),
    lockedAt: timestamp({ withTimezone: true }),
    lockedBy: text(),
    lastError: text(),
    createdAt: createdAt(),
    finishedAt: timestamp({ withTimezone: true }),
  },
  (table) => [
    primaryKey({ name: 'pk_jobs', columns: [table.id] }),
    // Partial: finished jobs pile up, and the claim query never looks at them.
    index('idx_jobs_queued_run_at_id')
      .on(table.runAt, table.id)
      .where(sql`${table.status} = 'queued'`),
    index('idx_jobs_running_locked_at')
      .on(table.lockedAt)
      .where(sql`${table.status} = 'running'`),
    // The admin list: newest first, with or without a status.
    index('idx_jobs_created_at_id').on(table.createdAt, table.id),
    index('idx_jobs_status_created_at_id').on(table.status, table.createdAt, table.id),
    check(
      'ck_jobs_status',
      sql`${table.status} in ('queued', 'running', 'succeeded', 'failed', 'dead')`,
    ),
    check('ck_jobs_attempts', sql`${table.attempts} >= 0 and ${table.maxAttempts} >= 1`),
  ],
);
