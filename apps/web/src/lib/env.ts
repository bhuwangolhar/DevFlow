import { z } from 'zod';

const webEnvSchema = z.object({
  VITE_API_BASE_URL: z
    .string()
    .regex(/^\/(?!\/)/, 'must be a same-origin path such as /api')
    .default('/api'),
});

export function parseWebEnv(source: Record<string, unknown>) {
  return webEnvSchema.parse(source);
}

export const env = parseWebEnv(import.meta.env);
