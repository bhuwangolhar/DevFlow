import {
  EMBEDDING_DIMENSIONS,
  estimateTokens,
  parseOutput,
  type JsonRequest,
  type LlmProvider,
} from './llm-provider';

/** Words that say nothing about the subject, and would make all texts look alike. */
const STOP_WORDS = new Set(
  'a an and are as at be but by can does for from has have i if in is it its my no not of on or so that the then there this to was we when where which will with you'.split(
    ' ',
  ),
);

/** FNV-1a: small, stable across machines and good enough to scatter words. */
function hash(word: string): number {
  let value = 0x811c9dc5;
  for (let i = 0; i < word.length; i += 1) {
    value = Math.imul(value ^ word.charCodeAt(i), 0x01000193);
  }
  return value >>> 0;
}

/**
 * Hashed bag of words, scaled to length 1. Texts that share words point the same way,
 * so similarity search behaves believably with no network and no key.
 */
export function mockEmbedding(text: string): number[] {
  const vector = new Array<number>(EMBEDDING_DIMENSIONS).fill(0);
  for (const word of text.toLowerCase().match(/[a-z0-9]+/g) ?? []) {
    if (STOP_WORDS.has(word)) continue;
    const index = hash(word) % EMBEDDING_DIMENSIONS;
    vector[index] = (vector[index] ?? 0) + 1;
  }
  const length = Math.hypot(...vector);
  // A zero vector has no direction, which cosine distance cannot handle.
  if (length === 0) vector[0] = 1;
  return length === 0 ? vector : vector.map((value) => value / length);
}

/** A fixed-form answer built from the file headings in the prompt. */
function mockSummary({ user }: JsonRequest<unknown>): unknown {
  const paths = [...user.matchAll(/^### (\S+)/gm)].map((match) => match[1] ?? '');
  const onlyDocs = paths.length > 0 && paths.every((path) => path.endsWith('.md'));
  const hasTests = paths.some((path) => /\.(test|spec)\./.test(path));
  return {
    summary: `Demo summary (mock provider): changes ${String(paths.length)} file(s): ${paths.slice(0, 5).join(', ')}.`,
    changeType: onlyDocs ? 'docs' : 'feature',
    riskLevel: onlyDocs || hasTests ? 'low' : 'medium',
    riskNotes: hasTests || onlyDocs ? [] : ['No test file is part of this change.'],
    suggestedTests: paths.slice(0, 3).map((path) => `Cover the changed behaviour in ${path}`),
  };
}

export function createMockProvider(
  respond: (request: JsonRequest<unknown>) => unknown = mockSummary,
): LlmProvider {
  return {
    name: 'mock',
    model: 'mock-1',
    embeddingModel: 'mock-bow-768',

    // Not async work, but errors must still arrive as a rejected promise, as with a real one.
    async generateJson<T>(request: JsonRequest<T>) {
      const text = JSON.stringify(await respond(request));
      const usage = {
        inputTokens: estimateTokens(request.system + request.user),
        outputTokens: estimateTokens(text),
      };
      return { data: parseOutput(text, request.schema, usage), usage };
    },

    embed(texts) {
      return Promise.resolve({
        vectors: texts.map(mockEmbedding),
        usage: { inputTokens: estimateTokens(texts.join(' ')), outputTokens: 0 },
      });
    },
  };
}
