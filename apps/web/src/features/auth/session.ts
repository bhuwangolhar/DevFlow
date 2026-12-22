import { createContext, useContext } from 'react';

export interface Session {
  isAuthenticated: boolean;
}

/** Always signed out until Step 13 provides a real session. UX only: the API enforces access. */
export const SessionContext = createContext<Session>({ isAuthenticated: false });

export function useSession(): Session {
  return useContext(SessionContext);
}
