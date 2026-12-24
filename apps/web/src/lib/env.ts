import { z } from 'zod';

const emptyToUndefined = (value: unknown) => {
  if (typeof value === 'string' && value.trim() === '') {
    return undefined;
  }
  return value;
};

const apiBaseUrlSchema = z.preprocess(
  emptyToUndefined,
  z
    .string()
    .trim()
    .default('/api')
    .refine((value) => {
      if (value.startsWith('/') && !value.startsWith('//')) {
        return true;
      }
      try {
        const parsed = new URL(value);
        return parsed.protocol === 'https:' || parsed.protocol === 'http:';
      } catch {
        return false;
      }
    }, 'must be a same-origin path such as /api or an http(s) URL')
    .transform((value) => (value.length > 1 ? value.replace(/\/+$/, '') : value)),
);

const webEnvSchema = z.object({
  VITE_API_BASE_URL: apiBaseUrlSchema,
});

export function parseWebEnv(source: Record<string, unknown>) {
  return webEnvSchema.parse(source);
}

export const env = parseWebEnv(import.meta.env);
