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
