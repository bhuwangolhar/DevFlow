import { sessionSchema, type Session } from '@devflow/shared';
import { z } from 'zod';
import { api } from '@/lib/api';
import { retryDelay, shouldRetry } from '@/lib/retry';

/** A sleeping server is retried; a real answer (401, 404, 429) is not. */
async function retryWhileWaking<T>(work: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await work();
    } catch (error) {
      if (!shouldRetry(attempt, error)) throw error;
      await new Promise((resolve) => setTimeout(resolve, retryDelay(attempt)));
    }
  }
}

/**
 * Tabs share the refresh cookie, and spending the same token twice ends the session.
 * The Web Lock makes tabs refresh one at a time, each with the newest cookie.
 */
function withRefreshLock<T>(work: () => Promise<T>): Promise<T> {
  if (!('locks' in navigator)) return work();
  return navigator.locks.request('devflow-refresh', work);
}

const post = <T>(path: string, schema: z.ZodType<T>) =>
  api.request(path, { method: 'POST', schema, skipAuthRefresh: true });

export const refreshSession = (): Promise<Session> =>
  retryWhileWaking(() => withRefreshLock(() => post('/v1/auth/refresh', sessionSchema)));

export const demoSignIn = (): Promise<Session> =>
  retryWhileWaking(() => post('/v1/auth/demo', sessionSchema));

export const logout = (): Promise<undefined> =>
  withRefreshLock(() => post('/v1/auth/logout', z.undefined()));
