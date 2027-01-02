import type { z } from 'zod';

/** Every provider returns vectors of this size. Step 30 builds the database column from it. */
export const EMBEDDING_DIMENSIONS = 768;

export interface Usage {
  inputTokens: number;
  outputTokens: number;
}

export interface JsonRequest<T> {
  system: string;
  user: string;
  schema: z.ZodType<T>;
  maxOutputTokens: number;
  timeoutMs: number;
}

/** The port. The rest of the app never imports a vendor SDK. */
export interface LlmProvider {
  readonly name: string;
  readonly model: string;
  readonly embeddingModel: string;
  generateJson<T>(request: JsonRequest<T>): Promise<{ data: T; usage: Usage }>;
  /** One vector per text, in the same order. */
  embed(texts: string[]): Promise<{ vectors: number[][]; usage: Usage }>;
}

/** The model answered, but not in the shape asked for. The only error worth an instant retry. */
export class LlmOutputError extends Error {
  override name = 'LlmOutputError';

  constructor(
    message: string,
    readonly usage: Usage,
  ) {
    super(message);
  }
}

/** Model output is untrusted input: parse it, then validate it. */
export function parseOutput<T>(text: string, schema: z.ZodType<T>, usage: Usage): T {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new LlmOutputError('The model did not return JSON', usage);
  }
  const result = schema.safeParse(value);
  if (!result.success) {
    // Field names only: the values came from the model and may repeat the diff.
    const fields = result.error.issues.map((issue) => issue.path.join('.') || '(root)');
    throw new LlmOutputError(`Invalid model output: ${[...new Set(fields)].join(', ')}`, usage);
  }
  return result.data;
}

/** About 4 characters per token for English and code. Used for budgets, not billing. */
export const estimateTokens = (text: string): number => Math.ceil(text.length / 4);
