import { z } from 'zod';

export const MERGE_BLOCK_CODES = [
  'NEEDS_APPROVALS',
  'CHANGES_REQUESTED',
  'CHECK_PENDING',
  'CHECK_FAILED',
  'STALE_REVIEW',
  'DRAFT',
] as const;
export type MergeBlockCode = (typeof MERGE_BLOCK_CODES)[number];

export const branchRuleSchema = z
  .object({
    /** A branch name, where * stands for any run of characters. */
    branchPattern: z
      .string()
      .regex(/^[A-Za-z0-9._/*-]{1,100}$/, 'letters, numbers, . _ / - and * only'),
    requiredApprovals: z.number().int().min(0).max(6).default(0),
    requiredCheckNames: z
      .array(z.string().trim().min(1).max(100))
      .max(20)
      .default([])
      .transform((names) => [...new Set(names)]),
    dismissStaleReviews: z.boolean().default(false),
    blockOnChangesRequested: z.boolean().default(true),
  })
  .meta({ id: 'BranchRule' });

export const branchProtectionSchema = z
  .object({ rules: z.array(branchRuleSchema).max(20) })
  .refine(({ rules }) => new Set(rules.map((rule) => rule.branchPattern)).size === rules.length, {
    path: ['rules'],
    message: 'Each pattern may appear once',
  })
  .meta({ id: 'BranchProtection' });

export const mergeabilitySchema = z
  .object({
    mergeable: z.boolean(),
    reasons: z.array(z.object({ code: z.enum(MERGE_BLOCK_CODES), message: z.string() })),
  })
  .meta({ id: 'Mergeability' });

export type BranchRule = z.infer<typeof branchRuleSchema>;
export type BranchProtection = z.infer<typeof branchProtectionSchema>;
export type Mergeability = z.infer<typeof mergeabilitySchema>;
