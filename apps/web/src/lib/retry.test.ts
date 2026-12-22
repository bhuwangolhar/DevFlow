import { describe, expect, it } from 'vitest';
import { ApiError } from './api-client';
import { MAX_WAKE_RETRIES, retryDelay, shouldRetry } from './retry';

const failure = (status: number) => new ApiError({ status, code: 'X', message: 'x' });

describe('retry policy', () => {
  it.each([0, 502, 503, 504])('retries status %i', (status) => {
    expect(shouldRetry(0, failure(status))).toBe(true);
  });

  it.each([401, 404, 500])('does not retry status %i', (status) => {
    expect(shouldRetry(0, failure(status))).toBe(false);
  });

  it('stops at the limit and caps the delay', () => {
    expect(shouldRetry(MAX_WAKE_RETRIES, failure(503))).toBe(false);
    expect(retryDelay(0)).toBe(1000);
    expect(retryDelay(8)).toBe(10_000);
  });
});
