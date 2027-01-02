import { sql } from 'drizzle-orm';
import {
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
import { apiTokens } from '../api-tokens/api-tokens.schema';
import { createdAt, id, updatedAt } from '../../common/db/columns';
import { aiRuns } from '../ai/ai.schema';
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

export const prReviews = pgTable(
  'pr_reviews',
  {
    id: id(),
    pullRequestId: uuid().notNull(),
    reviewerId: uuid().notNull(),
    state: text({ enum: ['approved', 'changes_requested', 'commented', 'dismissed'] }).notNull(),
    body: text().notNull().default(''),
    headSha: text().notNull(),
    submittedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ name: 'pk_pr_reviews', columns: [table.id] }),
    foreignKey({
      name: 'fk_pr_reviews_pull_request_id',
      columns: [table.pullRequestId],
      foreignColumns: [pullRequests.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'fk_pr_reviews_reviewer_id',
      columns: [table.reviewerId],
      foreignColumns: [users.id],
    }),
    index('idx_pr_reviews_pull_request_id_submitted_at').on(table.pullRequestId, table.submittedAt),
    index('idx_pr_reviews_reviewer_id').on(table.reviewerId),
    check(
      'ck_pr_reviews_state',
      sql`${table.state} in ('approved', 'changes_requested', 'commented', 'dismissed')`,
    ),
  ],
);

export const prComments = pgTable(
  'pr_comments',
  {
    id: id(),
    pullRequestId: uuid().notNull(),
    // Set when a comment belongs to a submitted review. Line comments are posted on their own.
    reviewId: uuid(),
    authorId: uuid().notNull(),
    filePath: text().notNull(),
    line: integer().notNull(),
    side: text({ enum: ['left', 'right'] }).notNull(),
    // Which diff the line number refers to.
    headSha: text().notNull(),
    body: text().notNull(),
    parentId: uuid(),
    resolvedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
  },
  (table) => [
    primaryKey({ name: 'pk_pr_comments', columns: [table.id] }),
    foreignKey({
      name: 'fk_pr_comments_pull_request_id',
      columns: [table.pullRequestId],
      foreignColumns: [pullRequests.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'fk_pr_comments_review_id',
      columns: [table.reviewId],
      foreignColumns: [prReviews.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'fk_pr_comments_author_id',
      columns: [table.authorId],
      foreignColumns: [users.id],
    }),
    foreignKey({
      name: 'fk_pr_comments_parent_id',
      columns: [table.parentId],
      foreignColumns: [table.id],
    }).onDelete('cascade'),
    index('idx_pr_comments_pull_request_id_created_at').on(table.pullRequestId, table.createdAt),
    index('idx_pr_comments_review_id').on(table.reviewId),
    index('idx_pr_comments_author_id').on(table.authorId),
    index('idx_pr_comments_parent_id').on(table.parentId),
    check('ck_pr_comments_side', sql`${table.side} in ('left', 'right')`),
    check('ck_pr_comments_line', sql`${table.line} > 0`),
  ],
);

export const checkRuns = pgTable(
  'check_runs',
  {
    id: id(),
    pullRequestId: uuid().notNull(),
    headSha: text().notNull(),
    name: text().notNull(),
    status: text({ enum: ['queued', 'in_progress', 'completed'] }).notNull(),
    conclusion: text({ enum: ['success', 'failure', 'neutral', 'cancelled'] }),
    summary: text().notNull().default(''),
    detailsUrl: text(),
    createdByTokenId: uuid().notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    primaryKey({ name: 'pk_check_runs', columns: [table.id] }),
    foreignKey({
      name: 'fk_check_runs_pull_request_id',
      columns: [table.pullRequestId],
      foreignColumns: [pullRequests.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'fk_check_runs_created_by_token_id',
      columns: [table.createdByTokenId],
      foreignColumns: [apiTokens.id],
    }),
    // Its index also covers the pull_request_id foreign key.
    unique('uq_check_runs_pull_request_id_head_sha_name').on(
      table.pullRequestId,
      table.headSha,
      table.name,
    ),
    index('idx_check_runs_created_by_token_id').on(table.createdByTokenId),
    check('ck_check_runs_status', sql`${table.status} in ('queued', 'in_progress', 'completed')`),
    check(
      'ck_check_runs_conclusion',
      sql`(${table.status} = 'completed') = (${table.conclusion} is not null) and (${table.conclusion} is null or ${table.conclusion} in ('success', 'failure', 'neutral', 'cancelled'))`,
    ),
  ],
);

export const branchProtectionRules = pgTable(
  'branch_protection_rules',
  {
    id: id(),
    projectId: uuid().notNull(),
    branchPattern: text().notNull(),
    requiredApprovals: integer().notNull().default(0),
    requiredCheckNames: text().array().notNull().default([]),
    dismissStaleReviews: boolean().notNull().default(false),
    blockOnChangesRequested: boolean().notNull().default(true),
  },
  (table) => [
    primaryKey({ name: 'pk_branch_protection_rules', columns: [table.id] }),
    foreignKey({
      name: 'fk_branch_protection_rules_project_id',
      columns: [table.projectId],
      foreignColumns: [projects.id],
    }).onDelete('cascade'),
    // Its index also covers the foreign key.
    unique('uq_branch_protection_rules_project_id_branch_pattern').on(
      table.projectId,
      table.branchPattern,
    ),
    check('ck_branch_protection_rules_approvals', sql`${table.requiredApprovals} between 0 and 6`),
  ],
);

/** One summary per head of a pull request, so an unchanged diff is never summarised twice. */
export const aiSummaries = pgTable(
  'ai_summaries',
  {
    pullRequestId: uuid().notNull(),
    headSha: text().notNull(),
    status: text({ enum: ['pending', 'ready', 'failed'] })
      .notNull()
      .default('pending'),
    /** Kept while a regeneration is pending or after one fails. */
    result: jsonb(),
    aiRunId: uuid(),
    provider: text(),
    model: text(),
    omittedFiles: integer().notNull().default(0),
    error: text(),
    generatedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    primaryKey({ name: 'pk_ai_summaries', columns: [table.pullRequestId, table.headSha] }),
    foreignKey({
      name: 'fk_ai_summaries_pull_request_id',
      columns: [table.pullRequestId],
      foreignColumns: [pullRequests.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'fk_ai_summaries_ai_run_id',
      columns: [table.aiRunId],
      foreignColumns: [aiRuns.id],
    }).onDelete('set null'),
    index('idx_ai_summaries_ai_run_id').on(table.aiRunId),
    check('ck_ai_summaries_status', sql`${table.status} in ('pending', 'ready', 'failed')`),
  ],
);
