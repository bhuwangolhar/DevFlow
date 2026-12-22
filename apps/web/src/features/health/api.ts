import { z } from 'zod';
import { api } from '@/lib/api';

const healthSchema = z.object({ status: z.literal('ok'), uptimeSeconds: z.number() });

export function fetchHealth(signal: AbortSignal) {
  return api.request('/health', { schema: healthSchema, signal });
}
