import { z } from 'zod';

const emptyToUndefined = (value: unknown) => {
  if (typeof value === 'string' && value.trim() === '') {
    return undefined;
  }
  return value;
};

function normalizeApiBaseUrl(raw: string): string {
  if (raw.startsWith('/') && !raw.startsWith('//')) {
    return raw.length > 1 ? raw.replace(/\/+$/, '') : raw;
  }

  const parsed = new URL(raw);
  const trimmedPath = parsed.pathname.replace(/\/+$/, '');
  const basePath = trimmedPath === '' || trimmedPath === '/' ? '/api' : trimmedPath;

  return `${parsed.origin}${basePath}`;
}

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
    .transform(normalizeApiBaseUrl),
);

const webEnvSchema = z.object({
  VITE_API_BASE_URL: apiBaseUrlSchema,
  // Empty: same origin (local). On Vercel: the API subdomain, since rewrites cannot carry sockets.
  VITE_SOCKET_URL: z.preprocess(emptyToUndefined, z.url({ protocol: /^https?$/ }).optional()),
});

export function parseWebEnv(source: Record<string, unknown>) {
  return webEnvSchema.parse(source);
}

export const env = parseWebEnv(import.meta.env);
