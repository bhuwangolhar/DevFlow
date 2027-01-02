import type { Server as HttpServer } from 'node:http';
import {
  REPLAY_LIMIT,
  SOCKET_PATH,
  subscribeSchema,
  type ActivityEvent,
  type SubscribeAck,
} from '@devflow/shared';
import type { Logger } from 'pino';
import { Server, type Socket } from 'socket.io';
import { z } from 'zod';
import { toLogSafeError } from '../../common/errors/log-safe-error';
import type { Env } from '../../config/env';
import type { Database } from '../../db/client';
import { createListener } from '../../db/listener';
import { verifySession } from '../auth';
import { createEventsService, EVENTS_CHANNEL } from '../events';
import { createProjectCatalog } from '../projects';

const room = (projectId: string) => `project:${projectId}`;
const notificationSchema = z.object({ projectId: z.uuid() });

interface SocketData {
  userId: string;
}
/** Both arguments come from the client, so neither is trusted. */
interface ClientEvents {
  subscribe: (input: unknown, ack: unknown) => void;
}
interface ServerEvents {
  event: (event: ActivityEvent) => void;
}
type InterServerEvents = Record<string, never>;
type ClientSocket = Socket<ClientEvents, ServerEvents, InterServerEvents, SocketData>;
type Ack = (result: SubscribeAck) => void;

export function createRealtime({
  server,
  db,
  env,
  logger,
}: {
  server: HttpServer;
  db: Database;
  env: Env;
  logger: Logger;
}) {
  const allowedOrigins = new Set([env.APP_ORIGIN, ...env.CORS_ORIGINS]);
  const io = new Server<ClientEvents, ServerEvents, InterServerEvents, SocketData>(server, {
    path: SOCKET_PATH,
    serveClient: false,
    // WebSocket only: no long polling, so no CORS setup and no sticky sessions.
    transports: ['websocket'],
    maxHttpBufferSize: 4096,
    // WebSockets ignore CORS, so the origin is checked here. Non-browsers send none.
    allowRequest: (request, decide) => {
      const origin = request.headers.origin;
      decide(null, origin === undefined || allowedOrigins.has(origin));
    },
  });
  const events = createEventsService(db);
  const projects = createProjectCatalog(db);

  /** Per project: the newest event already sent to the room by this instance. */
  const cursors = new Map<string, number>();
  /** Per project: subscribe and delivery run one after another, never interleaved. */
  const chains = new Map<string, Promise<unknown>>();

  function inOrder<T>(projectId: string, work: () => Promise<T>): Promise<T> {
    const next = (chains.get(projectId) ?? Promise.resolve()).then(work, work);
    chains.set(projectId, next);
    return next;
  }

  /** A notification is only a wake-up call: everything after the cursor is read and sent. */
  async function deliver(projectId: string): Promise<void> {
    let cursor = cursors.get(projectId);
    if (cursor === undefined) return;
    for (;;) {
      const sockets = await io.local.in(room(projectId)).fetchSockets();
      if (sockets.length === 0) {
        cursors.delete(projectId);
        return;
      }
      const batch = await events.listAfter(projectId, cursor, REPLAY_LIMIT);
      if (batch.length === 0) return;

      // Checked at every send, so a removed member stops receiving at once.
      const members = new Set(await projects.memberIds(projectId));
      for (const socket of sockets) {
        if (!members.has(socket.data.userId)) {
          socket.leave(room(projectId));
          continue;
        }
        for (const event of batch) socket.emit('event', event);
      }
      cursor = batch.at(-1)?.id ?? cursor;
      cursors.set(projectId, cursor);
    }
  }

  const wake = (projectId: string) => {
    void inOrder(projectId, () => deliver(projectId)).catch((error: unknown) => {
      // The cursor has not moved, so the next notification sends these again.
      logger.error({ err: toLogSafeError(error) }, 'Event delivery failed');
    });
  };

  const listener = createListener({
    connectionString: env.DATABASE_DIRECT_URL,
    channel: EVENTS_CHANNEL,
    logger,
    onNotify: (payload) => {
      try {
        wake(notificationSchema.parse(JSON.parse(payload)).projectId);
      } catch {
        logger.warn('Ignored a malformed notification');
      }
    },
    onReconnect: () => {
      for (const projectId of cursors.keys()) wake(projectId);
    },
  });

  io.use((socket, next) => {
    const { token } = socket.handshake.auth as { token?: unknown };
    const session =
      typeof token === 'string' ? verifySession(token, env.JWT_ACCESS_SECRET) : undefined;
    if (!session) {
      next(new Error('UNAUTHORIZED'));
      return;
    }
    socket.data.userId = session.userId;
    // The socket must not outlive its token. The client reconnects with a fresh one.
    const expiry = setTimeout(() => socket.disconnect(true), session.expiresAt - Date.now());
    socket.on('disconnect', () => clearTimeout(expiry));
    next();
  });

  async function subscribe(socket: ClientSocket, input: unknown): Promise<SubscribeAck> {
    const parsed = subscribeSchema.safeParse(input);
    if (!parsed.success) return { ok: false, code: 'BAD_REQUEST' };
    const { projectId, lastEventId } = parsed.data;
    if (!(await projects.isMember(projectId, socket.data.userId))) {
      return { ok: false, code: 'NOT_FOUND' };
    }

    return inOrder(projectId, async (): Promise<SubscribeAck> => {
      for (const joined of socket.rooms) {
        if (joined !== socket.id) await socket.leave(joined);
      }
      await socket.join(room(projectId));
      const latestEventId = await events.latestId(projectId);
      if (!cursors.has(projectId)) cursors.set(projectId, latestEventId);

      let truncated = false;
      if (lastEventId !== undefined) {
        const missed = await events.listAfter(projectId, lastEventId, REPLAY_LIMIT + 1);
        truncated = missed.length > REPLAY_LIMIT;
        if (!truncated) for (const event of missed) socket.emit('event', event);
      }
      return { ok: true, latestEventId, truncated };
    });
  }

  io.on('connection', (socket) => {
    socket.on('subscribe', (input, ack) => {
      if (typeof ack !== 'function') return;
      const reply = ack as Ack;
      // Caught here: an unhandled rejection would stop the whole process.
      subscribe(socket, input).then(reply, (error: unknown) => {
        logger.error({ err: toLogSafeError(error) }, 'Subscribe failed');
        reply({ ok: false, code: 'INTERNAL_ERROR' });
      });
    });
  });

  return {
    ready: listener.ready,
    /** Call before closing the HTTP server, which would otherwise wait for open sockets. */
    async close(): Promise<void> {
      await listener.stop();
      io.disconnectSockets(true);
      io.engine.close();
      await Promise.allSettled(chains.values());
    },
  };
}

export type Realtime = ReturnType<typeof createRealtime>;
