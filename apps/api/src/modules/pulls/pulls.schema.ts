import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { createdAt, id } from '../../common/db/columns';
import { projects } from '../projects/projects.schema';
import { users } from '../users/users.schema';

export const pullRequests = pgTable(
  'pull_requests',
  {
    id: id(),
    projectId: uuid().notNull(),
    number: integer().notNull(),
    title: text().notNull(),
    body: text().notNull().default(''),
    authorId: uuid().notNull(),
    sourceBranch: text().notNull(),
    targetBranch: text().notNull(),
    headSha: text().notNull(),
    status: text({ enum: ['open', 'merged', 'closed'] })
      .notNull()
      .default('open'),
    isDraft: boolean().notNull().default(false),
    mergedAt: timestamp({ withTimezone: true }),
    mergedBy: uuid(),
    closedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
  },
  (table) => [
    primaryKey({ name: 'pk_pull_requests', columns: [table.id] }),
    foreignKey({
      name: 'fk_pull_requests_project_id',
      columns: [table.projectId],
      foreignColumns: [projects.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'fk_pull_requests_author_id',
      columns: [table.authorId],
      foreignColumns: [users.id],
    }),
    foreignKey({
      name: 'fk_pull_requests_merged_by',
      columns: [table.mergedBy],
      foreignColumns: [users.id],
    }),
    unique('uq_pull_requests_project_id_number').on(table.projectId, table.number),
    index('idx_pull_requests_project_id_created_at_id').on(
      table.projectId,
      table.createdAt,
      table.id,
    ),
    index('idx_pull_requests_author_id').on(table.authorId),
    index('idx_pull_requests_merged_by').on(table.mergedBy),
    check('ck_pull_requests_status', sql`${table.status} in ('open', 'merged', 'closed')`),
    check('ck_pull_requests_branches', sql`${table.sourceBranch} <> ${table.targetBranch}`),
    check('ck_pull_requests_head_sha', sql`${table.headSha} ~ '^[0-9a-f]{40}$'`),
  ],
);

export const pullRequestFiles = pgTable(
  'pull_request_files',
  {
    id: id(),
    pullRequestId: uuid().notNull(),
    path: text().notNull(),
    oldPath: text(),
    changeType: text({ enum: ['added', 'modified', 'deleted', 'renamed'] }).notNull(),
    isBinary: boolean().notNull().default(false),
    isTruncated: boolean().notNull().default(false),
    additions: integer().notNull(),
    deletions: integer().notNull(),
    patch: text().notNull(),
  },
  (table) => [
    primaryKey({ name: 'pk_pull_request_files', columns: [table.id] }),
    foreignKey({
      name: 'fk_pull_request_files_pull_request_id',
      columns: [table.pullRequestId],
      foreignColumns: [pullRequests.id],
    }).onDelete('cascade'),
    // Its index also covers the foreign key.
    unique('uq_pull_request_files_pull_request_id_path').on(table.pullRequestId, table.path),
    check(
      'ck_pull_request_files_change_type',
      sql`${table.changeType} in ('added', 'modified', 'deleted', 'renamed')`,
    ),
  ],
);
