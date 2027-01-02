import { z } from 'zod';

/** What the model must return for a pull request. Anything else is rejected. */
export const prSummarySchema = z
  .object({
    summary: z.string().min(1).max(2000),
    changeType: z.enum(['feature', 'fix', 'refactor', 'test', 'docs', 'chore']),
    riskLevel: z.enum(['low', 'medium', 'high']),
    riskNotes: z.array(z.string().max(500)).max(8),
    suggestedTests: z.array(z.string().max(500)).max(8),
  })
  .meta({ id: 'PrSummary' });

export type PrSummary = z.infer<typeof prSummarySchema>;

export const prSummaryViewSchema = z
  .object({
    /** For the current head: nothing asked for yet, being written, written, or gave up. */
    status: z.enum(['none', 'pending', 'ready', 'failed']),
    /** Why the last attempt failed. */
    error: z.string().nullable(),
    /** The newest text there is. It may describe an earlier head. */
    summary: z
      .object({
        result: prSummarySchema,
        headSha: z.string(),
        isStale: z.boolean(),
        provider: z.string(),
        model: z.string(),
        /** Files the model did not see in full. */
        omittedFiles: z.number().int(),
        generatedAt: z.iso.datetime(),
      })
      .nullable(),
  })
  .meta({ id: 'PrSummaryView' });

export type PrSummaryView = z.infer<typeof prSummaryViewSchema>;
