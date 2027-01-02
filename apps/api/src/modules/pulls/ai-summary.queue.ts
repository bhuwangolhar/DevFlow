import { z } from 'zod';
import type { Transaction } from '../../common/unit-of-work';
import { defineJob, enqueue } from '../jobs';
import { createAiSummaryRepository } from './ai-summary.repository';

export const summarisePull = defineJob({
  type: 'ai.pr_summary',
  schema: z.object({ pullRequestId: z.uuid(), headSha: z.string() }),
  maxAttempts: 3,
});

/**
 * Runs in the caller's transaction and only writes rows, so a slow or broken AI
 * provider can never delay or fail a pull request.
 */
export async function queuePrSummary(
  tx: Transaction,
  pullRequestId: string,
  headSha: string,
  { force = false } = {},
): Promise<boolean> {
  const requested = await createAiSummaryRepository(tx).request(pullRequestId, headSha, force);
  if (requested) await enqueue(tx, summarisePull, { pullRequestId, headSha });
  return requested;
}
