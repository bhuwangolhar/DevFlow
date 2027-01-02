import { Client } from 'pg';
import type { Logger } from 'pino';

export interface ListenerOptions {
  /** A direct connection: LISTEN belongs to one session, so a pooled string will not work. */
  connectionString: string;
  channel: string;
  logger: Logger;
  onNotify: (payload: string) => void;
  /** Called after a lost connection is restored: notifications sent meanwhile are gone. */
  onReconnect: () => void;
  maxDelayMs?: number;
}

export function createListener(options: ListenerOptions) {
  const { connectionString, channel, logger, onNotify, onReconnect, maxDelayMs = 30_000 } = options;
  let client: Client | undefined;
  let timer: NodeJS.Timeout | undefined;
  let stopped = false;
  let delay = 500;
  let connectedBefore = false;
  let markReady: () => void = () => undefined;
  const ready = new Promise<void>((resolve) => (markReady = resolve));

  async function connect(): Promise<void> {
    if (stopped) return;
    const next = new Client({ connectionString, keepAlive: true });
    let lost = false;
    const retry = (error?: unknown) => {
      if (lost || stopped) return;
      lost = true;
      logger.warn({ err: error, delay }, 'Listener disconnected, reconnecting');
      void next.end().catch(() => undefined);
      timer = setTimeout(() => void connect(), delay);
      delay = Math.min(delay * 2, maxDelayMs);
    };
    next.on('error', retry);
    next.on('end', () => retry());
    next.on('notification', (message) => {
      if (message.payload) onNotify(message.payload);
    });
    try {
      await next.connect();
      // An identifier cannot be a query parameter. The channel is a constant in our code.
      await next.query(`listen ${next.escapeIdentifier(channel)}`);
    } catch (error) {
      retry(error);
      return;
    }
    client = next;
    delay = 500;
    markReady();
    if (connectedBefore) onReconnect();
    connectedBefore = true;
  }

  void connect();

  return {
    ready,
    async stop(): Promise<void> {
      stopped = true;
      clearTimeout(timer);
      await client?.end().catch(() => undefined);
    },
  };
}
