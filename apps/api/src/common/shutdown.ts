import type { Server } from 'node:http';
import type { Logger } from 'pino';

export interface ShutdownOptions {
  /** Absent in the worker process, which serves no HTTP. */
  server?: Server;
  logger: Logger;
  timeoutMs?: number;
  cleanups?: ReadonlyArray<() => Promise<void>>;
  /** Runs before the server closes, for long-lived connections it would wait on. */
  beforeClose?: () => Promise<void>;
  exit?: (code: number) => void;
}

function closeServer(server: Server): Promise<void> {
  return new Promise((resolve, reject) => {
    server.close((error) => {
      if (error) {
        reject(error);
        return;
      }
      resolve();
    });
    server.closeIdleConnections();
  });
}

export function createShutdownHandler(options: ShutdownOptions): (signal: string) => Promise<void> {
  const { server, logger, timeoutMs = 10_000, cleanups = [], beforeClose } = options;
  const exit = options.exit ?? ((code: number) => process.exit(code));
  let shuttingDown = false;

  return async (signal: string): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, 'Shutdown started');

    const forceTimer = setTimeout(() => {
      logger.error({ timeoutMs }, 'Shutdown timed out, forcing exit');
      exit(1);
    }, timeoutMs);
    forceTimer.unref();

    try {
      if (beforeClose) await beforeClose();
      if (server) await closeServer(server);
      for (const cleanup of cleanups) {
        await cleanup();
      }
      clearTimeout(forceTimer);
      logger.info('Shutdown complete');
      exit(0);
    } catch (err) {
      clearTimeout(forceTimer);
      logger.error({ err }, 'Shutdown failed');
      exit(1);
    }
  };
}
