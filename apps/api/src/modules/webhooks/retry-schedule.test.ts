import { describe, expect, it } from 'vitest';
import { retryDelayMs, RETRY_DELAYS_MS } from './retry-schedule';

describe('retry schedule', () => {
  it('follows the list, then stops', () => {
    const middle = () => 0.5;
    const delays = RETRY_DELAYS_MS.map((_delay, index) => retryDelayMs(index + 1, middle));
    expect(delays).toEqual([...RETRY_DELAYS_MS]);
    expect(retryDelayMs(RETRY_DELAYS_MS.length + 1, middle)).toBeNull();
  });

  it('spreads each wait by up to 20%', () => {
    expect(retryDelayMs(1, () => 0)).toBe(8_000);
    expect(retryDelayMs(1, () => 1)).toBe(12_000);
  });
});
