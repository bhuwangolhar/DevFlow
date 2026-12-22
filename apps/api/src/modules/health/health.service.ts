import type { Logger } from 'pino';

export interface ReadinessCheck {
  name: string;
  check: () => Promise<void>;
}

export type CheckStatus = 'ok' | 'fail';

export interface ReadinessReport {
  ready: boolean;
  checks: Record<string, CheckStatus>;
}

export interface HealthServiceOptions {
  readinessChecks: readonly ReadinessCheck[];
  logger: Logger;
  checkTimeoutMs?: number;
}

function withTimeout(promise: Promise<void>, ms: number): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`Readiness check timed out after ${String(ms)} ms`));
    }, ms);
  });
  return Promise.race([promise, timeout]).finally(() => {
    clearTimeout(timer);
  });
}

export function createHealthService(options: HealthServiceOptions) {
  const { readinessChecks, logger, checkTimeoutMs = 2000 } = options;

  return {
    getLiveness() {
      return { status: 'ok' as const, uptimeSeconds: Math.floor(process.uptime()) };
    },

    async getReadiness(): Promise<ReadinessReport> {
      const results = await Promise.all(
        readinessChecks.map(async ({ name, check }) => {
          try {
            await withTimeout(check(), checkTimeoutMs);
            return [name, 'ok'] as const;
          } catch (err) {
            logger.warn({ check: name, err }, 'Readiness check failed');
            return [name, 'fail'] as const;
          }
        }),
      );
      return {
        ready: results.every(([, status]) => status === 'ok'),
        checks: Object.fromEntries(results),
      };
    },
  };
}

export type HealthService = ReturnType<typeof createHealthService>;
