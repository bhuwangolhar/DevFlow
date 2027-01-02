import { z } from 'zod';

export const JOB_STATES = ['queued', 'running', 'succeeded', 'failed', 'dead'] as const;

export const adminStatusSchema = z.object({ isAdmin: z.boolean() }).meta({ id: 'AdminStatus' });

export const jobListQuerySchema = z.object({
  status: z.enum(JOB_STATES).optional(),
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export const adminJobSchema = z
  .object({
    id: z.uuid(),
    type: z.string(),
    status: z.enum(JOB_STATES),
    /** Ids only: jobs never carry copies of data. */
    payload: z.unknown(),
    attempts: z.number().int(),
    maxAttempts: z.number().int(),
    lastError: z.string().nullable(),
    runAt: z.iso.datetime(),
    createdAt: z.iso.datetime(),
    finishedAt: z.iso.datetime().nullable(),
  })
  .meta({ id: 'AdminJob' });

export const adminJobListSchema = z
  .object({
    items: z.array(adminJobSchema),
    nextCursor: z.string().nullable(),
    counts: z.object(
      Object.fromEntries(JOB_STATES.map((state) => [state, z.number().int()])) as Record<
        (typeof JOB_STATES)[number],
        z.ZodNumber
      >,
    ),
  })
  .meta({ id: 'AdminJobList' });

export type AdminJob = z.infer<typeof adminJobSchema>;
export type AdminJobList = z.infer<typeof adminJobListSchema>;
export type JobListQuery = z.infer<typeof jobListQuerySchema>;
