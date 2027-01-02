import { duplicatesSchema, type DuplicateCheck, type Duplicates } from '@devflow/shared';
import { NotFoundError } from '../../common/errors/app-error';
import { createUnitOfWork } from '../../common/unit-of-work';
import type { Database } from '../../db/client';
import { duplicateThreshold, type AiService } from '../ai';
import { createEmbeddingsRepository, findNearest } from './embeddings.repository';
import { contentHash, embeddingText } from './embeddings.text';
import { createIssuesRepository } from './issues.repository';

export interface DuplicatesOptions {
  db: Database;
  ai: AiService;
  threshold?: number | undefined;
}

export function createDuplicatesService({ db, ai, threshold }: DuplicatesOptions) {
  const unitOfWork = createUnitOfWork(db);
  const minimum = duplicateThreshold(ai.embeddingModel, threshold);

  async function search(
    projectId: string,
    vector: number[],
    excludeId?: string,
  ): Promise<Duplicates> {
    const rows = await unitOfWork((tx) =>
      findNearest(tx, {
        projectId,
        vector,
        model: ai.embeddingModel,
        ...(excludeId && { excludeId }),
      }),
    );
    return duplicatesSchema.parse({
      status: 'ready',
      items: rows
        .map(({ number, title, closedAt, distance }) => ({
          number,
          title,
          isClosed: closedAt !== null,
          similarity: 1 - distance,
        }))
        .filter((item) => item.similarity >= minimum),
    });
  }

  return {
    /** Uses the stored vector, so viewing an issue costs no model call. */
    async forIssue(projectId: string, number: number): Promise<Duplicates> {
      const issue = await createIssuesRepository(db).findByNumber(projectId, number);
      if (!issue) throw new NotFoundError('Issue not found');
      const stored = await createEmbeddingsRepository(db).find(issue.id);
      const hash = contentHash(ai.embeddingModel, embeddingText(issue));
      if (stored?.contentHash !== hash) return { status: 'pending', items: [] };
      return search(projectId, stored.embedding, issue.id);
    },

    /** For an issue still being written. Never an error: it must not stop anyone filing. */
    async forDraft(projectId: string, draft: DuplicateCheck): Promise<Duplicates> {
      let vector: number[] | undefined;
      try {
        const subject = { projectId, subjectId: projectId, promptVersion: 'issue-draft-v1' };
        [vector] = (await ai.embed(subject, [embeddingText(draft)])).vectors;
      } catch {
        // The failed run is recorded in ai_runs.
      }
      return vector ? search(projectId, vector) : { status: 'unavailable', items: [] };
    },
  };
}

export type DuplicatesService = ReturnType<typeof createDuplicatesService>;
