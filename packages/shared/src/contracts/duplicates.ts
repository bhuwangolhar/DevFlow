import { z } from 'zod';

export const duplicateCheckSchema = z
  .object({
    title: z.string().trim().min(3).max(256),
    body: z.string().max(20_000).default(''),
  })
  .meta({ id: 'DuplicateCheck' });

export const duplicatesSchema = z
  .object({
    /** 'pending': the issue is not indexed yet. 'unavailable': the AI could not be asked. */
    status: z.enum(['ready', 'pending', 'unavailable']),
    items: z.array(
      z.object({
        number: z.number().int(),
        title: z.string(),
        isClosed: z.boolean(),
        /** Cosine similarity: 1 means the same direction. Not a probability. */
        similarity: z.number(),
      }),
    ),
  })
  .meta({ id: 'Duplicates' });

export type DuplicateCheck = z.infer<typeof duplicateCheckSchema>;
export type Duplicates = z.infer<typeof duplicatesSchema>;
