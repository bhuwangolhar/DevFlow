import { z } from 'zod';
import { MAX_DIFF_CHARS } from '../diff';
import { userSummarySchema } from './issues';

export const PULL_STATUSES = ['open', 'merged', 'closed'] as const;
const CHANGE_TYPES = ['added', 'modified', 'deleted', 'renamed'] as const;

export const branchName = z
  .string()
  .regex(/^[A-Za-z0-9._/-]{1,100}$/, 'letters, numbers, . _ / - only');
const diff = z.string().min(1, 'Paste a diff').max(MAX_DIFF_CHARS);
const headSha = z
  .string()
  .regex(/^[0-9a-fA-F]{40}$/, 'a full 40-character commit SHA')
  .transform((value) => value.toLowerCase());

export const createPullSchema = z
  .object({
    title: z.string().trim().min(1).max(256),
    body: z.string().max(50_000).default(''),
    sourceBranch: branchName,
    /** Defaults to the project's default branch. */
    targetBranch: branchName.optional(),
    isDraft: z.boolean().default(false),
    diff,
    /** Generated from the diff when left out. */
    headSha: headSha.optional(),
  })
  .meta({ id: 'CreatePull' });

export const createRevisionSchema = z
  .object({ diff, headSha: headSha.optional() })
  .meta({ id: 'CreateRevision' });

export const pullListQuerySchema = z.object({
  status: z.enum(PULL_STATUSES).optional(),
  cursor: z.string().max(300).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export const pullSchema = z
  .object({
    id: z.uuid(),
    number: z.number().int(),
    title: z.string(),
    body: z.string(),
    author: userSummarySchema,
    sourceBranch: z.string(),
    targetBranch: z.string(),
    headSha: z.string(),
    status: z.enum(PULL_STATUSES),
    isDraft: z.boolean(),
    stats: z.object({
      files: z.number().int(),
      additions: z.number().int(),
      deletions: z.number().int(),
    }),
    mergedAt: z.iso.datetime().nullable(),
    mergedBy: userSummarySchema.nullable(),
    closedAt: z.iso.datetime().nullable(),
    createdAt: z.iso.datetime(),
  })
  .meta({ id: 'Pull' });

export const pullListSchema = z
  .object({ items: z.array(pullSchema), nextCursor: z.string().nullable() })
  .meta({ id: 'PullList' });

export const pullFileSchema = z
  .object({
    id: z.uuid(),
    path: z.string(),
    oldPath: z.string().nullable(),
    changeType: z.enum(CHANGE_TYPES),
    isBinary: z.boolean(),
    isTruncated: z.boolean(),
    additions: z.number().int(),
    deletions: z.number().int(),
    patch: z.string(),
  })
  .meta({ id: 'PullFile' });

export const pullFileListSchema = z
  .object({ items: z.array(pullFileSchema) })
  .meta({ id: 'PullFileList' });

export type Pull = z.infer<typeof pullSchema>;
export type PullFile = z.infer<typeof pullFileSchema>;
export type CreatePull = z.infer<typeof createPullSchema>;
export type CreateRevision = z.infer<typeof createRevisionSchema>;
export type PullListQuery = z.infer<typeof pullListQuerySchema>;
