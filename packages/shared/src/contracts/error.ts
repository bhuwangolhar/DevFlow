import { z } from 'zod';

export const errorResponseSchema = z
  .object({
    error: z.object({
      // A string, not an enum, so an older web build tolerates newer codes.
      code: z.string(),
      message: z.string(),
      details: z.record(z.string(), z.unknown()).default({}),
      requestId: z.string().optional(),
    }),
  })
  .meta({ id: 'ErrorResponse' });

export type ErrorResponse = z.infer<typeof errorResponseSchema>;
