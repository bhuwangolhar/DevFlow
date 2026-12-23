import type { z } from 'zod';

export function jsonContent(schema: z.ZodType) {
  return { content: { 'application/json': { schema } } };
}
