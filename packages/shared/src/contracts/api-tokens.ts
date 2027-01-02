import { z } from 'zod';

export const TOKEN_SCOPES = [
  'issues:read',
  'issues:write',
  'pulls:read',
  'pulls:write',
  'checks:write',
] as const;
export type TokenScope = (typeof TOKEN_SCOPES)[number];
export const TOKEN_PREFIX = 'dfp_';

export const createTokenSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    scopes: z
      .array(z.enum(TOKEN_SCOPES))
      .min(1, 'Choose at least one scope')
      .transform((scopes) => [...new Set(scopes)]),
    expiresInDays: z.coerce.number().int().min(1).max(365).default(90),
  })
  .meta({ id: 'CreateToken' });

export const apiTokenSchema = z
  .object({
    id: z.uuid(),
    name: z.string(),
    prefix: z.string(),
    scopes: z.array(z.enum(TOKEN_SCOPES)),
    expiresAt: z.iso.datetime(),
    lastUsedAt: z.iso.datetime().nullable(),
    createdAt: z.iso.datetime(),
  })
  .meta({ id: 'ApiToken' });

export const apiTokenListSchema = z
  .object({ items: z.array(apiTokenSchema) })
  .meta({ id: 'ApiTokenList' });

/** The only response that ever contains the token itself. */
export const createdTokenSchema = apiTokenSchema
  .extend({ token: z.string() })
  .meta({ id: 'CreatedToken' });

export type ApiToken = z.infer<typeof apiTokenSchema>;
export type CreateToken = z.infer<typeof createTokenSchema>;
