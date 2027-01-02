import type { Env } from '../../config/env';
import type { Database } from '../../db/client';
import { createAiService, type AiService } from './ai.service';
import { createLlmProvider } from './create-provider';

export { AiLimitError, createAiService, type AiService } from './ai.service';
export { EMBEDDING_DIMENSIONS, LlmOutputError, type LlmProvider } from './llm-provider';
export { createMockProvider } from './mock-provider';
export { redactSecrets } from './redaction';
export { cosineSimilarity, duplicateThreshold, precisionRecall } from './similarity';
export { CUT_MARKER } from './token-budget';
export {
  buildPrSummaryPrompt,
  PR_SUMMARY_OUTPUT_TOKENS,
  PR_SUMMARY_PROMPT_VERSION,
} from './prompts/pr-summary';

export function createAiModule(env: Env, db: Database): AiService {
  return createAiService({
    db,
    provider: createLlmProvider(env),
    dailyLimit: env.AI_DAILY_RUN_LIMIT,
    embeddingLimit: env.AI_DAILY_EMBED_LIMIT,
  });
}
