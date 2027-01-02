import { createGeminiProvider } from './gemini-provider';
import type { LlmProvider } from './llm-provider';
import { createMockProvider } from './mock-provider';

export interface ProviderSettings {
  AI_PROVIDER: 'mock' | 'gemini';
  GEMINI_API_KEY?: string | undefined;
  GEMINI_MODEL: string;
}

export function createLlmProvider(env: ProviderSettings): LlmProvider {
  if (env.AI_PROVIDER === 'mock') return createMockProvider();
  // The env schema already requires the key; this narrows the type.
  if (!env.GEMINI_API_KEY) throw new Error('GEMINI_API_KEY is not set');
  return createGeminiProvider({ apiKey: env.GEMINI_API_KEY, model: env.GEMINI_MODEL });
}
