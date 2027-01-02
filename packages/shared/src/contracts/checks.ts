import { z } from 'zod';

export const CHECK_STATUSES = ['queued', 'in_progress', 'completed'] as const;
export const CHECK_CONCLUSIONS = ['success', 'failure', 'neutral', 'cancelled'] as const;

export const reportCheckSchema = z
  .object({
    headSha: z.string().regex(/^[0-9a-f]{40}$/),
    name: z.string().trim().min(1).max(100),
    status: z.enum(CHECK_STATUSES),
    conclusion: z.enum(CHECK_CONCLUSIONS).nullable().default(null),
    summary: z.string().max(2000).default(''),
    detailsUrl: z
      .url({ protocol: /^https?$/ })
      .max(500)
      .nullable()
      .default(null),
  })
  .refine((check) => (check.status === 'completed') === (check.conclusion !== null), {
    path: ['conclusion'],
    message: 'required when completed, and only then',
  })
  .meta({ id: 'ReportCheck' });

export const checkSchema = z
  .object({
    id: z.uuid(),
    headSha: z.string(),
    name: z.string(),
    status: z.enum(CHECK_STATUSES),
    conclusion: z.enum(CHECK_CONCLUSIONS).nullable(),
    summary: z.string(),
    detailsUrl: z.string().nullable(),
    updatedAt: z.iso.datetime(),
  })
  .meta({ id: 'Check' });

export const checkListSchema = z.object({ items: z.array(checkSchema) }).meta({ id: 'CheckList' });

export type ReportCheck = z.infer<typeof reportCheckSchema>;
export type Check = z.infer<typeof checkSchema>;
export type CheckConclusion = (typeof CHECK_CONCLUSIONS)[number];
