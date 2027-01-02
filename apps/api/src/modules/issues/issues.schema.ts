import { ISSUE_PRIORITIES } from '@devflow/shared';
import { sql, type SQL } from 'drizzle-orm';
import {
  check,
  customType,
  foreignKey,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
  vector,
} from 'drizzle-orm/pg-core';
import { createdAt, id, updatedAt } from '../../common/db/columns';
import { EMBEDDING_DIMENSIONS } from '../ai/llm-provider';
import { labels, projectMembers, projects, workflowStates } from '../projects/projects.schema';
import { users } from '../users/users.schema';

const tsvector = customType<{ data: string }>({ dataType: () => 'tsvector' });

export const issues = pgTable(
  'issues',
  {
    id: id(),
    projectId: uuid().notNull(),
    number: integer().notNull(),
    title: text().notNull(),
    body: text().notNull().default(''),
    stateId: uuid().notNull(),
    priority: text({ enum: ISSUE_PRIORITIES }).notNull().default('medium'),
    assigneeId: uuid(),
    reporterId: uuid().notNull(),
    // The migration adds COLLATE "C", which Drizzle cannot express.
    boardRank: text().notNull(),
    closedAt: timestamp({ withTimezone: true }),
    searchVector: tsvector().generatedAlwaysAs(
      (): SQL =>
        sql`setweight(to_tsvector('english', ${issues.title}), 'A') || setweight(to_tsvector('english', ${issues.body}), 'B')`,
    ),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    primaryKey({ name: 'pk_issues', columns: [table.id] }),
    foreignKey({
      name: 'fk_issues_project_id',
      columns: [table.projectId],
      foreignColumns: [projects.id],
    }).onDelete('cascade'),
    // Composite: an issue cannot use another project's state.
    foreignKey({
      name: 'fk_issues_state_id',
      columns: [table.projectId, table.stateId],
      foreignColumns: [workflowStates.projectId, workflowStates.id],
    }),
    // Composite: the assignee must be a member. The migration limits SET NULL to assignee_id.
    foreignKey({
      name: 'fk_issues_assignee_id',
      columns: [table.projectId, table.assigneeId],
      foreignColumns: [projectMembers.projectId, projectMembers.userId],
    }).onDelete('set null'),
    foreignKey({
      name: 'fk_issues_reporter_id',
      columns: [table.reporterId],
      foreignColumns: [users.id],
    }),
    unique('uq_issues_project_id_number').on(table.projectId, table.number),
    index('idx_issues_project_id_state_id_board_rank').on(
      table.projectId,
      table.stateId,
      table.boardRank,
    ),
    index('idx_issues_project_id_created_at_id').on(table.projectId, table.createdAt, table.id),
    index('idx_issues_project_id_assignee_id').on(table.projectId, table.assigneeId),
    index('idx_issues_reporter_id').on(table.reporterId),
    index('idx_issues_search_vector').using('gin', table.searchVector),
    check('ck_issues_title_not_blank', sql`length(trim(${table.title})) > 0`),
    check('ck_issues_priority', sql`${table.priority} in ('low', 'medium', 'high', 'urgent')`),
  ],
);

export const issueLabels = pgTable(
  'issue_labels',
  {
    issueId: uuid().notNull(),
    labelId: uuid().notNull(),
  },
  (table) => [
    primaryKey({ name: 'pk_issue_labels', columns: [table.issueId, table.labelId] }),
    foreignKey({
      name: 'fk_issue_labels_issue_id',
      columns: [table.issueId],
      foreignColumns: [issues.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'fk_issue_labels_label_id',
      columns: [table.labelId],
      foreignColumns: [labels.id],
    }).onDelete('cascade'),
    index('idx_issue_labels_label_id').on(table.labelId),
  ],
);

export const issueComments = pgTable(
  'issue_comments',
  {
    id: id(),
    issueId: uuid().notNull(),
    authorId: uuid().notNull(),
    body: text().notNull(),
    createdAt: createdAt(),
    editedAt: timestamp({ withTimezone: true }),
  },
  (table) => [
    primaryKey({ name: 'pk_issue_comments', columns: [table.id] }),
    foreignKey({
      name: 'fk_issue_comments_issue_id',
      columns: [table.issueId],
      foreignColumns: [issues.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'fk_issue_comments_author_id',
      columns: [table.authorId],
      foreignColumns: [users.id],
    }),
    index('idx_issue_comments_issue_id_created_at_id').on(table.issueId, table.createdAt, table.id),
    index('idx_issue_comments_author_id').on(table.authorId),
    check('ck_issue_comments_body_not_blank', sql`length(trim(${table.body})) > 0`),
  ],
);

/** One vector per issue, for finding possible duplicates. */
export const issueEmbeddings = pgTable(
  'issue_embeddings',
  {
    issueId: uuid().notNull(),
    embedding: vector({ dimensions: EMBEDDING_DIMENSIONS }).notNull(),
    /** Vectors from different models cannot be compared. */
    model: text().notNull(),
    contentHash: text().notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    primaryKey({ name: 'pk_issue_embeddings', columns: [table.issueId] }),
    foreignKey({
      name: 'fk_issue_embeddings_issue_id',
      columns: [table.issueId],
      foreignColumns: [issues.id],
    }).onDelete('cascade'),
    index('idx_issue_embeddings_embedding').using('hnsw', table.embedding.op('vector_cosine_ops')),
  ],
);
