import { z } from 'zod';

export const SOCKET_PATH = '/api/socket.io';
export const REPLAY_LIMIT = 200;

export const subscribeSchema = z.object({
  projectId: z.uuid(),
  /** The newest event this client has seen. Later ones are replayed. */
  lastEventId: z.number().int().min(0).optional(),
});

export const subscribeAckSchema = z.discriminatedUnion('ok', [
  z.object({
    ok: z.literal(true),
    latestEventId: z.number().int().min(0),
    /** More was missed than is replayed: reload everything. */
    truncated: z.boolean(),
  }),
  z.object({ ok: z.literal(false), code: z.enum(['BAD_REQUEST', 'NOT_FOUND', 'INTERNAL_ERROR']) }),
]);

export type Subscribe = z.infer<typeof subscribeSchema>;
export type SubscribeAck = z.infer<typeof subscribeAckSchema>;
