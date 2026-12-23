import { z } from 'zod';

export const healthResponseSchema = z
  .object({ status: z.literal('ok'), uptimeSeconds: z.number().int().min(0) })
  .meta({ id: 'HealthResponse' });

export const readinessResponseSchema = z
  .object({
    status: z.enum(['ready', 'not_ready']),
    checks: z.record(z.string(), z.enum(['ok', 'fail'])),
  })
  .meta({ id: 'ReadinessResponse' });

export type HealthResponse = z.infer<typeof healthResponseSchema>;
export type ReadinessResponse = z.infer<typeof readinessResponseSchema>;
