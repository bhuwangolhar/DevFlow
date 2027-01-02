import { z } from 'zod';
import { ISSUE_PRIORITIES, STATE_CATEGORIES } from '../domain';
import { labelSchema } from './labels';
import { workflowStateSchema } from './projects';

const title = z.string().trim().min(1).max(256);
const body = z.string().max(50_000);
const priority = z.enum(ISSUE_PRIORITIES);
const labelIds = z
  .array(z.uuid())
  .max(20)
  .transform((ids) => [...new Set(ids)]);

export const createIssueSchema = z
  .object({
    title,
    body: body.default(''),
    priority: priority.default('medium'),
    assigneeId: z.uuid().nullable().default(null),
    labelIds: labelIds.default([]),
  })
  .meta({ id: 'CreateIssue' });

export const updateIssueSchema = z
  .object({ title, body, priority, assigneeId: z.uuid().nullable(), stateId: z.uuid(), labelIds })
  .partial()
  .refine((value) => Object.keys(value).length > 0, 'provide at least one field')
  .meta({ id: 'UpdateIssue' });

export const issueListQuerySchema = z.object({
  state: z.uuid().optional(),
  label: z.uuid().optional(),
  assignee: z.union([z.literal('none'), z.uuid()]).optional(),
  q: z.string().trim().min(1).max(200).optional(),
  cursor: z.string().max(300).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export const userSummarySchema = z
  .object({
    id: z.uuid(),
    login: z.string(),
    displayName: z.string(),
    avatarUrl: z.string().nullable(),
  })
  .meta({ id: 'UserSummary' });

export const issueSchema = z
  .object({
    id: z.uuid(),
    number: z.number().int(),
    title: z.string(),
    body: z.string(),
    priority,
    state: z.object({ id: z.uuid(), name: z.string(), category: z.enum(STATE_CATEGORIES) }),
    labels: z.array(labelSchema),
    assignee: userSummarySchema.nullable(),
    reporter: userSummarySchema,
    boardRank: z.string(),
    closedAt: z.iso.datetime().nullable(),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  })
  .meta({ id: 'Issue' });

export const issueListSchema = z
  .object({ items: z.array(issueSchema), nextCursor: z.string().nullable() })
  .meta({ id: 'IssueList' });

export const moveIssueSchema = z
  .object({
    stateId: z.uuid(),
    /** The card that ends up directly above the moved one. */
    afterId: z.uuid().nullable().default(null),
    /** The card that ends up below it. With both null, the card goes to the bottom. */
    beforeId: z.uuid().nullable().default(null),
  })
  .meta({ id: 'MoveIssue' });

export const boardSchema = z
  .object({
    columns: z.array(
      z.object({
        state: workflowStateSchema,
        issues: z.array(issueSchema.omit({ body: true })),
        hasMore: z.boolean(),
      }),
    ),
  })
  .meta({ id: 'Board' });

export type MoveIssue = z.infer<typeof moveIssueSchema>;
export type Board = z.infer<typeof boardSchema>;
export type CreateIssue = z.infer<typeof createIssueSchema>;
export type UpdateIssue = z.infer<typeof updateIssueSchema>;
export type IssueListQuery = z.infer<typeof issueListQuerySchema>;
export type Issue = z.infer<typeof issueSchema>;
export type UserSummary = z.infer<typeof userSummarySchema>;
