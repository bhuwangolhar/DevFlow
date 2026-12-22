import { ApiError } from './api-client';

// Network failure and gateway errors: what a sleeping free-tier server looks like.
const WAKING_STATUSES = new Set([0, 502, 503, 504]);
export const MAX_WAKE_RETRIES = 9;

export function shouldRetry(failureCount: number, error: unknown): boolean {
  return (
    error instanceof ApiError &&
    WAKING_STATUSES.has(error.status) &&
    failureCount < MAX_WAKE_RETRIES
  );
}

/** 1, 2, 4, 8, then 10 s: about 65 s in total. */
export function retryDelay(attempt: number): number {
  return Math.min(1000 * 2 ** attempt, 10_000);
}
