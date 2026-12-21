import { createServer, type Server } from 'node:http';
import { describe, expect, it, vi } from 'vitest';
import { buildSilentLogger } from '../test/helpers';
import { createShutdownHandler } from './shutdown';

async function listen(): Promise<Server> {
  const server = createServer((_req, res) => {
    res.end('ok');
  });
  await new Promise<void>((resolve) => {
    server.listen(0, resolve);
  });
  return server;
}

describe('createShutdownHandler', () => {
  it('closes the server, runs cleanups in order and exits 0', async () => {
    const server = await listen();
    const order: string[] = [];
    const exit = vi.fn<(code: number) => void>();
    const handler = createShutdownHandler({
      server,
      logger: buildSilentLogger(),
      exit,
      cleanups: [
        () => {
          order.push('first');
          return Promise.resolve();
        },
        () => {
          order.push('second');
          return Promise.resolve();
        },
      ],
    });

    await handler('SIGTERM');

    expect(server.listening).toBe(false);
    expect(order).toEqual(['first', 'second']);
    expect(exit).toHaveBeenCalledExactlyOnceWith(0);
  });

  it('ignores a second signal while shutting down', async () => {
    const server = await listen();
    const exit = vi.fn<(code: number) => void>();
    const cleanup = vi.fn<() => Promise<void>>(() => Promise.resolve());
    const handler = createShutdownHandler({
      server,
      logger: buildSilentLogger(),
      exit,
      cleanups: [cleanup],
    });

    await Promise.all([handler('SIGTERM'), handler('SIGINT')]);

    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledTimes(1);
  });

  it('exits 1 when a cleanup fails', async () => {
    const server = await listen();
    const exit = vi.fn<(code: number) => void>();
    const handler = createShutdownHandler({
      server,
      logger: buildSilentLogger(),
      exit,
      cleanups: [() => Promise.reject(new Error('pool.end failed'))],
    });

    await handler('SIGTERM');

    expect(exit).toHaveBeenCalledExactlyOnceWith(1);
  });

  it('forces exit 1 when shutdown exceeds the timeout', async () => {
    const server = await listen();
    const exit = vi.fn<(code: number) => void>();
    const handler = createShutdownHandler({
      server,
      logger: buildSilentLogger(),
      exit,
      timeoutMs: 20,
      cleanups: [() => new Promise<void>(() => undefined)],
    });

    void handler('SIGTERM');

    await vi.waitFor(() => {
      expect(exit).toHaveBeenCalledWith(1);
    });
  });
});
