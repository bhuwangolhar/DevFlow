import type { Session as ApiSession, User } from '@devflow/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api } from '@/lib/api';
import { ApiError } from '@/lib/api-client';
import { demoSignIn, logout, refreshSession } from './api';
import { SessionContext, type Session } from './session';

export function SessionProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  // In memory only: a script cannot read it back from storage after a reload.
  const token = useRef<string | null>(null);
  const [state, setState] = useState<{ status: Session['status']; user: User | null }>({
    status: 'loading',
    user: null,
  });

  const signedIn = useCallback((session: ApiSession) => {
    token.current = session.accessToken;
    setState({ status: 'authenticated', user: session.user });
  }, []);

  const signedOut = useCallback(() => {
    token.current = null;
    queryClient.clear();
    setState({ status: 'anonymous', user: null });
  }, [queryClient]);

  const refresh = useCallback(async (): Promise<boolean> => {
    try {
      signedIn(await refreshSession());
      return true;
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) signedOut();
      else setState((old) => (old.status === 'loading' ? { status: 'error', user: null } : old));
      return false;
    }
  }, [signedIn, signedOut]);

  useEffect(() => {
    api.setAuth({ getAccessToken: () => token.current, refresh });
    void refresh();
    return () => {
      api.setAuth(null);
    };
  }, [refresh]);

  const value = useMemo<Session>(
    () => ({
      ...state,
      getAccessToken: () => token.current,
      refresh,
      signInDemo: async () => {
        const session = await demoSignIn();
        queryClient.clear();
        signedIn(session);
      },
      signOut: async () => {
        await logout();
        signedOut();
      },
      retry: () => {
        setState({ status: 'loading', user: null });
        void refresh();
      },
    }),
    [state, queryClient, signedIn, signedOut, refresh],
  );

  return <SessionContext value={value}>{children}</SessionContext>;
}
