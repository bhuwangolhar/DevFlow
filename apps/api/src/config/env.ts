import { z } from 'zod';

const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;

const originList = z
  .string()
  .default('http://localhost:5173')
  .transform((value) =>
    value
      .split(',')
      .map((item) => item.trim())
      .filter((item) => item.length > 0),
  )
  .pipe(z.array(z.url()));

const postgresUrl = z.url({
  protocol: /^postgres(ql)?$/,
  error: 'must be a postgres:// or postgresql:// URL',
});

// Not z.coerce.boolean(): that turns the string "false" into true.
const booleanFlag = z
  .enum(['true', 'false'])
  .default('false')
  .transform((value) => value === 'true');

// Compose passes unset variables through as empty strings.
const optionalString = z
  .string()
  .optional()
  .transform((value) => (value === '' ? undefined : value));

const secret = z.string().min(32, 'must be at least 32 characters');

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    LOG_LEVEL: z.enum(LOG_LEVELS).default('info'),
    CORS_ORIGINS: originList,
    TRUST_PROXY: z.coerce.number().int().min(0).default(0),
    DATABASE_URL: postgresUrl,
    DATABASE_DIRECT_URL: postgresUrl.optional(),
    DB_POOL_MAX: z.coerce.number().int().min(1).max(10).default(5),
    RUN_MIGRATIONS_ON_BOOT: booleanFlag,
    // The origin the browser sees: used for the OAuth callback and the redirect after sign-in.
    APP_ORIGIN: z
      .url({ protocol: /^https?$/ })
      .default('http://localhost:5173')
      .transform((value) => new URL(value).origin),
    JWT_ACCESS_SECRET: secret,
    COOKIE_SECRET: secret,
    // Encrypts webhook signing secrets at rest. Changing it makes stored ones unreadable.
    ENCRYPTION_KEY: secret,
    // Development only: lets webhooks reach localhost and private networks.
    ALLOW_PRIVATE_WEBHOOK_TARGETS: booleanFlag,
    AI_PROVIDER: z.enum(['mock', 'gemini']).default('mock'),
    GEMINI_API_KEY: optionalString,
    GEMINI_MODEL: z.string().min(1).default('gemini-3.5-flash-lite'),
    // Model calls per project per day, counted separately for summaries and embeddings.
    AI_DAILY_RUN_LIMIT: z.coerce.number().int().min(0).default(50),
    AI_DAILY_EMBED_LIMIT: z.coerce.number().int().min(0).default(500),
    // Overrides the built-in similarity threshold for possible duplicates.
    DUPLICATE_THRESHOLD: z.preprocess(
      (value) => (value === '' ? undefined : value),
      z.coerce.number().min(0).max(1).optional(),
    ),
    // GitHub logins that may see the job queue of every project. Empty: nobody.
    ADMIN_LOGINS: z
      .string()
      .default('')
      .transform((value) =>
        value
          .split(',')
          .map((login) => login.trim().toLowerCase())
          .filter(Boolean),
      ),
    GITHUB_CLIENT_ID: optionalString,
    GITHUB_CLIENT_SECRET: optionalString,
    DEMO_MODE: booleanFlag,
    // Render's free tier has no background workers, so the API runs the job loop there.
    RUN_WORKER_IN_API: booleanFlag,
    JOB_POLL_MS: z.coerce.number().int().min(100).max(60_000).default(2000),
  })
  .refine((env) => Boolean(env.GITHUB_CLIENT_ID) === Boolean(env.GITHUB_CLIENT_SECRET), {
    path: ['GITHUB_CLIENT_SECRET'],
    message: 'set both GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET, or neither',
  })
  .refine((env) => env.AI_PROVIDER !== 'gemini' || Boolean(env.GEMINI_API_KEY), {
    path: ['GEMINI_API_KEY'],
    message: 'is required when AI_PROVIDER is gemini',
  })
  // Anyone can sign in as a demo user, so on a public server none may be an operator.
  .refine(
    (env) =>
      !env.APP_ORIGIN.startsWith('https:') ||
      !env.ADMIN_LOGINS.some((login) => login.startsWith('demo-')),
    { path: ['ADMIN_LOGINS'], message: 'must not list a demo account on a public deployment' },
  )
  // A public deployment must never be able to reach its own network.
  .refine((env) => !(env.ALLOW_PRIVATE_WEBHOOK_TARGETS && env.APP_ORIGIN.startsWith('https:')), {
    path: ['ALLOW_PRIVATE_WEBHOOK_TARGETS'],
    message: 'must stay false when APP_ORIGIN is https',
  })
  .transform((env) => ({
    ...env,
    DATABASE_DIRECT_URL: env.DATABASE_DIRECT_URL ?? env.DATABASE_URL,
  }));

export type Env = z.infer<typeof envSchema>;

export class EnvValidationError extends Error {
  readonly issues: string[];

  constructor(issues: string[]) {
    super(
      `Invalid environment configuration:\n${issues.map((issue) => `  - ${issue}`).join('\n')}`,
    );
    this.name = 'EnvValidationError';
    this.issues = issues;
  }
}

export function parseEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    throw new EnvValidationError(
      result.error.issues.map((issue) => {
        const path = issue.path.map(String).join('.');
        return `${path.length > 0 ? path : '(root)'}: ${issue.message}`;
      }),
    );
  }
  return result.data;
}
