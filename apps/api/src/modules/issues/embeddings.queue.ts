import { z } from 'zod';
import type { Transaction } from '../../common/unit-of-work';
import { defineJob, enqueue } from '../jobs';

export const embedIssue = defineJob({
  type: 'issue.embed',
  schema: z.object({ issueId: z.uuid() }),
});

/** Carries the id only: the job reads the text as it is when it runs. */
export async function queueEmbedding(tx: Transaction, issueId: string): Promise<void> {
  await enqueue(tx, embedIssue, { issueId });
}
