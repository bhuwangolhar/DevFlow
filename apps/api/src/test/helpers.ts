import type { Logger } from 'pino';
import { createLogger } from '../common/logger';
import { parseEnv, type Env } from '../config/env';

export function buildTestEnv(overrides: Partial<Env> = {}): Env {
  return { ...parseEnv({ NODE_ENV: 'test', LOG_LEVEL: 'silent' }), ...overrides };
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
