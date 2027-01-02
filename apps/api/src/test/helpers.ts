import type { Logger } from 'pino';
import { createLogger } from '../common/logger';
import { parseEnv, type Env } from '../config/env';

export function buildTestEnv(overrides: Partial<Env> = {}): Env {
  const env = parseEnv({
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    // Never connected to: tests that need a database use createTestDatabase().
    DATABASE_URL: 'postgresql://unused:unused@127.0.0.1:1/unused_test',
    JWT_ACCESS_SECRET: 'test-only-access-secret-0123456789',
    COOKIE_SECRET: 'test-only-cookie-secret-0123456789',
    ENCRYPTION_KEY: 'test-only-encryption-key-0123456789',
  });
  return { ...env, ...overrides };
}

export function buildSilentLogger(): Logger {
  return createLogger(buildTestEnv());
}

export function buildCapturingLogger(): { logger: Logger; lines: string[] } {
  const lines: string[] = [];
  const logger = createLogger(buildTestEnv({ LOG_LEVEL: 'info' }), {
    write: (message: string) => {
      lines.push(message);
    },
  });
  return { logger, lines };
}
