import { z } from 'zod';
import { userSummarySchema } from './issues';

export const REVIEW_STATES = ['approved', 'changes_requested', 'commented', 'dismissed'] as const;
export const DIFF_SIDES = ['left', 'right'] as const;

const headSha = z.string().regex(/^[0-9a-f]{40}$/);
const text = z.string().trim().min(1, 'Write something first').max(20_000);

export const createReviewSchema = z
  .object({
    state: z.enum(['approved', 'changes_requested', 'commented']),
    body: z.string().trim().max(20_000).default(''),
    /** The head the reviewer looked at. A newer push makes the request fail. */
    headSha,
  })
  .refine((review) => review.state === 'approved' || review.body.length > 0, {
    path: ['body'],
    message: 'Explain what you think',
  })
  .meta({ id: 'CreateReview' });

/** Either a new thread on a line of the diff, or a reply to a thread. */
export const createPullCommentSchema = z
  .union([
    z.object({ parentId: z.uuid(), body: text }),
    z.object({
      filePath: z.string().min(1).max(1000),
      line: z.number().int().positive(),
      side: z.enum(DIFF_SIDES),
      headSha,
      body: text,
    }),
  ])
  .meta({ id: 'CreatePullComment' });

export const reviewSchema = z
  .object({
    id: z.uuid(),
    reviewer: userSummarySchema,
    state: z.enum(REVIEW_STATES),
    body: z.string(),
    headSha: z.string(),
    submittedAt: z.iso.datetime(),
  })
  .meta({ id: 'Review' });

const reviewerStanding = z.object({
  user: userSummarySchema,
  /** Given for an earlier head than the current one. */
  isStale: z.boolean(),
});

export const reviewListSchema = z
  .object({
    items: z.array(reviewSchema),
    summary: z.object({
      approvals: z.array(reviewerStanding),
      changesRequested: z.array(reviewerStanding),
    }),
  })
  .meta({ id: 'ReviewList' });

export const pullCommentSchema = z
  .object({
    id: z.uuid(),
    parentId: z.uuid().nullable(),
    author: userSummarySchema,
    filePath: z.string(),
    line: z.number().int(),
    side: z.enum(DIFF_SIDES),
    headSha: z.string(),
    /** The diff has changed since, so the line number may no longer point at the same code. */
    isOutdated: z.boolean(),
    body: z.string(),
    resolvedAt: z.iso.datetime().nullable(),
    createdAt: z.iso.datetime(),
  })
  .meta({ id: 'PullComment' });

export const pullCommentListSchema = z
  .object({ items: z.array(pullCommentSchema) })
  .meta({ id: 'PullCommentList' });

export type CreateReview = z.infer<typeof createReviewSchema>;
export type CreatePullComment = z.infer<typeof createPullCommentSchema>;
export type Review = z.infer<typeof reviewSchema>;
export type ReviewList = z.infer<typeof reviewListSchema>;
export type PullComment = z.infer<typeof pullCommentSchema>;
export type DiffSide = (typeof DIFF_SIDES)[number];
