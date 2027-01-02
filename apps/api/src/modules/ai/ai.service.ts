import { createUnitOfWork } from '../../common/unit-of-work';
import type { Database } from '../../db/client';
import { createAiRepository, lockUsage, type AiRunKind } from './ai.repository';
import { LlmOutputError, type JsonRequest, type LlmProvider, type Usage } from './llm-provider';

export interface RunSubject {
  projectId: string;
  subjectId: string;
  promptVersion: string;
}

export class AiLimitError extends Error {
  override name = 'AiLimitError';
  constructor() {
    super('The daily AI limit for this project is used up');
  }
}

export interface AiServiceOptions {
  db: Database;
  provider: LlmProvider;
  /** Per project, per UTC day, for summaries. */
  dailyLimit: number;
  /** Separate, because embeddings are far cheaper and far more frequent. */
  embeddingLimit?: number;
}

/** Every model call goes through here, so each one is capped and recorded. */
export function createAiService({
  db,
  provider,
  dailyLimit,
  embeddingLimit = dailyLimit,
}: AiServiceOptions) {
  const unitOfWork = createUnitOfWork(db);
  const repository = createAiRepository(db);

  /** Takes a slot before calling, so parallel jobs cannot all slip under the limit. */
  function reserve(kind: AiRunKind, subject: RunSubject, model: string): Promise<string> {
    return unitOfWork(async (tx) => {
      await lockUsage(tx, subject.projectId, kind);
      const scoped = createAiRepository(tx);
      if (
        (await scoped.countToday(subject.projectId, kind)) >=
        (kind === 'embedding' ? embeddingLimit : dailyLimit)
      ) {
        throw new AiLimitError();
      }
      return scoped.start({ ...subject, kind, model, provider: provider.name });
    });
  }

  /** No database transaction is open while the model is working. */
  async function recorded<T>(runId: string, call: (spent: Usage) => Promise<T>): Promise<T> {
    const spent = { inputTokens: 0, outputTokens: 0 };
    const started = performance.now();
    const finish = (status: 'succeeded' | 'failed', error: string | null) =>
      repository.finish(runId, {
        ...spent,
        status,
        error,
        latencyMs: Math.round(performance.now() - started),
      });
    let result: T;
    try {
      result = await call(spent);
    } catch (error) {
      // Only our own messages: a vendor's error text can quote the request.
      await finish(
        'failed',
        error instanceof LlmOutputError ? error.message : 'The provider request failed',
      );
      throw error;
    }
    await finish('succeeded', null);
    return result;
  }

  const add = (total: Usage, usage: Usage) => {
    total.inputTokens += usage.inputTokens;
    total.outputTokens += usage.outputTokens;
  };

  return {
    embeddingModel: provider.embeddingModel,

    async generateJson<T>(subject: RunSubject, request: JsonRequest<T>) {
      const runId = await reserve('pr_summary', subject, provider.model);
      const data = await recorded(runId, async (spent) => {
        const once = async () => {
          try {
            const answer = await provider.generateJson(request);
            add(spent, answer.usage);
            return answer.data;
          } catch (error) {
            if (error instanceof LlmOutputError) add(spent, error.usage);
            throw error;
          }
        };
        try {
          return await once();
        } catch (error) {
          // A malformed answer gets one more try; anything else is the caller's to retry.
          if (!(error instanceof LlmOutputError)) throw error;
          return once();
        }
      });
      return { data, runId, provider: provider.name, model: provider.model };
    },

    async embed(subject: RunSubject, texts: string[]) {
      const runId = await reserve('embedding', subject, provider.embeddingModel);
      const vectors = await recorded(runId, async (spent) => {
        const answer = await provider.embed(texts);
        add(spent, answer.usage);
        return answer.vectors;
      });
      return { vectors, runId, model: provider.embeddingModel };
    },
  };
}

export type AiService = ReturnType<typeof createAiService>;
