import { SOCKET_PATH, subscribeAckSchema } from '@devflow/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { useSession } from '@/features/auth/session';
import { env } from '@/lib/env';

/** Keeps a project's screens current. Events only say "something changed": data is refetched. */
export function useLiveProject(projectId: string): boolean {
  const queryClient = useQueryClient();
  const session = useSession();
  const [live, setLive] = useState(false);
  // The session object changes on every refresh; the socket must not reconnect for that.
  const sessionRef = useRef(session);
  useEffect(() => {
    sessionRef.current = session;
  });

  useEffect(() => {
    let lastEventId: number | undefined;
    let closed = false;
    const reload = () => {
      // Mid-mutation a refetch could undo an optimistic update; it refetches when it settles.
      if (queryClient.isMutating() > 0) return;
      void queryClient.invalidateQueries({ queryKey: ['projects', projectId] });
    };

    const options = {
      path: SOCKET_PATH,
      transports: ['websocket'],
      // A callback, so every reconnect sends the newest token.
      auth: (send: (data: object) => void) => send({ token: sessionRef.current.getAccessToken() }),
    };
    const socket = env.VITE_SOCKET_URL ? io(env.VITE_SOCKET_URL, options) : io(options);

    socket.on('connect', () => {
      socket.emit('subscribe', { projectId, lastEventId }, (input: unknown) => {
        const ack = subscribeAckSchema.safeParse(input);
        if (!ack.success || !ack.data.ok) return;
        setLive(true);
        // First join: cover changes made between loading the page and subscribing.
        if (lastEventId === undefined || ack.data.truncated) reload();
        lastEventId = Math.max(lastEventId ?? 0, ack.data.latestEventId);
      });
    });
    socket.on('event', (event: { id: number }) => {
      lastEventId = Math.max(lastEventId ?? 0, event.id);
      reload();
    });

    const reconnect = () => {
      // Socket.IO does not retry by itself after a rejection or a server-side disconnect.
      void sessionRef.current.refresh().then((ok) => {
        if (ok && !closed) setTimeout(() => !closed && socket.connect(), 1000);
      });
    };
    socket.on('connect_error', (error) => {
      setLive(false);
      if (error.message === 'UNAUTHORIZED') reconnect();
    });
    socket.on('disconnect', (reason) => {
      setLive(false);
      if (reason === 'io server disconnect') reconnect();
    });

    return () => {
      closed = true;
      socket.close();
      setLive(false);
    };
  }, [projectId, queryClient]);

  return live;
}
