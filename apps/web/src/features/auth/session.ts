import type { User } from '@devflow/shared';
import { createContext, useContext } from 'react';

export interface Session {
  status: 'loading' | 'authenticated' | 'anonymous' | 'error';
  user: User | null;
  signInDemo: () => Promise<void>;
  signOut: () => Promise<void>;
  retry: () => void;
  /** For the WebSocket handshake, which cannot go through the API client. */
  getAccessToken: () => string | null;
  refresh: () => Promise<boolean>;
}

const unavailable = () => Promise.reject(new Error('SessionProvider is missing'));

/** UX only: the API enforces access. */
export const SessionContext = createContext<Session>({
  status: 'anonymous',
  user: null,
  signInDemo: unavailable,
  signOut: unavailable,
  retry: () => undefined,
  getAccessToken: () => null,
  refresh: () => Promise.resolve(false),
});

export const useSession = (): Session => useContext(SessionContext);
