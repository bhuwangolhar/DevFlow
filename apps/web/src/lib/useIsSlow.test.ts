import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useIsSlow } from './useIsSlow';

afterEach(() => {
  vi.useRealTimers();
});

describe('useIsSlow', () => {
  it('turns true after the delay and resets when the work ends', () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(({ active }) => useIsSlow(active, 1000), {
      initialProps: { active: true },
    });
    expect(result.current).toBe(false);

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(result.current).toBe(true);

    rerender({ active: false });
    expect(result.current).toBe(false);
  });
});
