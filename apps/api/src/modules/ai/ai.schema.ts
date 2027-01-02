import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  uuid,
} from 'drizzle-orm/pg-core';
import { createdAt, id } from '../../common/db/columns';
import { projects } from '../projects/projects.schema';

export const aiRuns = pgTable(
  'ai_runs',
  {
    id: id(),
    projectId: uuid().notNull(),
    kind: text({ enum: ['pr_summary', 'embedding'] }).notNull(),
    /** A pull request or an issue, so there is no single foreign key. */
    subjectId: uuid().notNull(),
    provider: text().notNull(),
    model: text().notNull(),
    promptVersion: text().notNull(),
    inputTokens: integer().notNull().default(0),
    outputTokens: integer().notNull().default(0),
    latencyMs: integer(),
    status: text({ enum: ['running', 'succeeded', 'failed'] })
      .notNull()
      .default('running'),
    error: text(),
    createdAt: createdAt(),
  },
  (table) => [
    primaryKey({ name: 'pk_ai_runs', columns: [table.id] }),
    foreignKey({
      name: 'fk_ai_runs_project_id',
      columns: [table.projectId],
      foreignColumns: [projects.id],
    }).onDelete('cascade'),
    // Serves the daily count, and covers the foreign key.
    index('idx_ai_runs_project_id_kind_created_at').on(
      table.projectId,
      table.kind,
      table.createdAt,
    ),
    check('ck_ai_runs_kind', sql`${table.kind} in ('pr_summary', 'embedding')`),
    check('ck_ai_runs_status', sql`${table.status} in ('running', 'succeeded', 'failed')`),
  ],
);
