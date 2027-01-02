import type { z } from 'zod';

/** One kind of job: its name, payload shape and retry budget, declared in one place. */
export interface JobDefinition<T> {
  type: string;
  schema: z.ZodType<T>;
  maxAttempts: number;
}

export function defineJob<T>({
  type,
  schema,
  maxAttempts = 5,
}: {
  type: string;
  schema: z.ZodType<T>;
  maxAttempts?: number;
}): JobDefinition<T> {
  return { type, schema, maxAttempts };
}

/** Throw from a handler when retrying cannot help. */
export class PermanentJobError extends Error {
  override name = 'PermanentJobError';
}
