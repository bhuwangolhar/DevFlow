import { describe, expect, it } from 'vitest';
import { EnvValidationError, parseEnv } from './env';

const DATABASE_URL = 'postgresql://user:pw@localhost:5432/app';
const SECRETS = {
  JWT_ACCESS_SECRET: 'a'.repeat(32),
  COOKIE_SECRET: 'b'.repeat(32),
  ENCRYPTION_KEY: 'c'.repeat(32),
};
const parse = (extra: NodeJS.ProcessEnv = {}) => parseEnv({ DATABASE_URL, ...SECRETS, ...extra });

describe('parseEnv', () => {
  it('applies defaults when only the required variables are set', () => {
    expect(parse()).toEqual({
      NODE_ENV: 'development',
      PORT: 3000,
      LOG_LEVEL: 'info',
      CORS_ORIGINS: ['http://localhost:5173'],
      TRUST_PROXY: 0,
      DATABASE_URL,
      DATABASE_DIRECT_URL: DATABASE_URL,
      DB_POOL_MAX: 5,
      RUN_MIGRATIONS_ON_BOOT: false,
      ALLOW_PRIVATE_WEBHOOK_TARGETS: false,
      AI_PROVIDER: 'mock',
      GEMINI_MODEL: 'gemini-3.5-flash-lite',
      AI_DAILY_RUN_LIMIT: 50,
      AI_DAILY_EMBED_LIMIT: 500,
      ADMIN_LOGINS: [],
      APP_ORIGIN: 'http://localhost:5173',
      ...SECRETS,
      DEMO_MODE: false,
      RUN_WORKER_IN_API: false,
      JOB_POLL_MS: 2000,
    });
  });

  it('parses a comma-separated origin list and trims whitespace', () => {
    const env = parse({ CORS_ORIGINS: 'https://a.example.com, https://b.example.com ' });
    expect(env.CORS_ORIGINS).toEqual(['https://a.example.com', 'https://b.example.com']);
  });

  it('coerces numeric variables', () => {
    const env = parse({ PORT: '8080', TRUST_PROXY: '2', DB_POOL_MAX: '10' });
    expect([env.PORT, env.TRUST_PROXY, env.DB_POOL_MAX]).toEqual([8080, 2, 10]);
  });

  it('fails fast with a message naming the invalid variable', () => {
    expect(() => parse({ PORT: 'abc' })).toThrow(EnvValidationError);
    expect(() => parse({ PORT: 'abc' })).toThrow(/PORT/);
  });

  it('rejects a CORS origin that is not a URL', () => {
    expect(() => parse({ CORS_ORIGINS: 'not a url' })).toThrow(/CORS_ORIGINS/);
  });

  it('reports every invalid variable in one error', () => {
    expect(() => parse({ PORT: '0', LOG_LEVEL: 'loud' })).toThrow(/PORT[\s\S]*LOG_LEVEL/);
  });

  it('requires DATABASE_URL', () => {
    expect(() => parseEnv({})).toThrow(/DATABASE_URL/);
  });

  it('rejects a non-postgres URL without echoing its password', () => {
    let message = '';
    try {
      parseEnv({ DATABASE_URL: 'mysql://user:topsecret@localhost/app' });
    } catch (error) {
      message = String(error);
    }
    expect(message).toContain('DATABASE_URL');
    expect(message).not.toContain('topsecret');
  });

  it('keeps a separate direct URL when provided', () => {
    const direct = 'postgresql://owner:pw@localhost:5432/app';
    expect(parse({ DATABASE_DIRECT_URL: direct }).DATABASE_DIRECT_URL).toBe(direct);
  });

  it('reads boolean flags strictly', () => {
    expect(parse({ RUN_MIGRATIONS_ON_BOOT: 'false' }).RUN_MIGRATIONS_ON_BOOT).toBe(false);
    expect(parse({ RUN_MIGRATIONS_ON_BOOT: 'true' }).RUN_MIGRATIONS_ON_BOOT).toBe(true);
    expect(() => parse({ RUN_MIGRATIONS_ON_BOOT: 'yes' })).toThrow(/RUN_MIGRATIONS_ON_BOOT/);
  });

  it('rejects short secrets and a half-configured OAuth app', () => {
    expect(() => parse({ JWT_ACCESS_SECRET: 'short' })).toThrow(/JWT_ACCESS_SECRET/);
    expect(() => parse({ GITHUB_CLIENT_ID: 'id' })).toThrow(/GITHUB_CLIENT_SECRET/);
    expect(parse({ GITHUB_CLIENT_ID: '' }).GITHUB_CLIENT_ID).toBeUndefined();
  });

  it('refuses private webhook targets on a public origin', () => {
    const flag = { ALLOW_PRIVATE_WEBHOOK_TARGETS: 'true' };
    expect(parse(flag).ALLOW_PRIVATE_WEBHOOK_TARGETS).toBe(true);
    expect(() => parse({ ...flag, APP_ORIGIN: 'https://devflow.example.com' })).toThrow(
      /ALLOW_PRIVATE_WEBHOOK_TARGETS/,
    );
  });

  it('needs a key for the real AI provider', () => {
    expect(() => parse({ AI_PROVIDER: 'gemini' })).toThrow(/GEMINI_API_KEY/);
    expect(() => parse({ AI_PROVIDER: 'gemini', GEMINI_API_KEY: '' })).toThrow(/GEMINI_API_KEY/);
    expect(parse({ AI_PROVIDER: 'gemini', GEMINI_API_KEY: 'key' }).AI_PROVIDER).toBe('gemini');
  });

  it('refuses a demo account as operator on a public origin', () => {
    const admin = { ADMIN_LOGINS: ' Demo-Maintainer, octocat ' };
    expect(parse(admin).ADMIN_LOGINS).toEqual(['demo-maintainer', 'octocat']);
    expect(() => parse({ ...admin, APP_ORIGIN: 'https://devflow.example.com' })).toThrow(
      /ADMIN_LOGINS/,
    );
  });

  it('limits the pool size', () => {
    expect(() => parse({ DB_POOL_MAX: '11' })).toThrow(/DB_POOL_MAX/);
  });
});
