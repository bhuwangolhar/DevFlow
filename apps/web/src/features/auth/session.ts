import type { User } from '@devflow/shared';
import { createContext, useContext } from 'react';

export interface Session {
  status: 'loading' | 'authenticated' | 'anonymous' | 'error';
  user: User | null;
  signInDemo: () => Promise<void>;
  signOut: () => Promise<void>;
  retry: () => void;
}

const unavailable = () => Promise.reject(new Error('SessionProvider is missing'));

/** UX only: the API enforces access. */
export const SessionContext = createContext<Session>({
  status: 'anonymous',
  user: null,
  signInDemo: unavailable,
  signOut: unavailable,
  retry: () => undefined,
});

export const useSession = (): Session => useContext(SessionContext);
