import { createUnitOfWork } from '../../common/unit-of-work';
import type { Database } from '../../db/client';
import { AiLimitError, type AiService } from '../ai';
import { handleJob, PermanentJobError, type JobHandler } from '../jobs';
import { embedIssue } from './embeddings.queue';
import { createEmbeddingsRepository } from './embeddings.repository';
import { contentHash, embeddingText } from './embeddings.text';

export function createEmbeddingHandler({ db, ai }: { db: Database; ai: AiService }): JobHandler {
  const unitOfWork = createUnitOfWork(db);
  const repository = createEmbeddingsRepository(db);

  return handleJob(embedIssue, async ({ issueId }) => {
    const issue = await repository.findText(issueId);
    if (!issue) return;
    const text = embeddingText(issue);
    const hash = contentHash(ai.embeddingModel, text);
    // Unchanged text is never paid for twice, which also makes a repeated job harmless.
    if ((await repository.find(issueId))?.contentHash === hash) return;

    let vector: number[] | undefined;
    try {
      const subject = {
        projectId: issue.projectId,
        subjectId: issueId,
        promptVersion: 'issue-embed-v1',
      };
      [vector] = (await ai.embed(subject, [text])).vectors;
    } catch (error) {
      // Retrying within seconds cannot help, and a failed job stays visible.
      if (error instanceof AiLimitError) throw new PermanentJobError(error.message);
      throw error;
    }
    if (!vector) throw new Error('The provider returned no vector');
    const embedding = vector;

    await unitOfWork(async (tx) => {
      const scoped = createEmbeddingsRepository(tx);
      const current = await scoped.lockText(issueId);
      // Edited while the model worked: that edit queued its own job, so drop this one.
      if (!current || contentHash(ai.embeddingModel, embeddingText(current)) !== hash) return;
      await scoped.upsert({ issueId, embedding, model: ai.embeddingModel, contentHash: hash });
    });
  });
}
