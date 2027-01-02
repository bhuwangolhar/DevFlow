const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

/** The wait after each failure. When the list runs out, the delivery is dead. */
export const RETRY_DELAYS_MS = [
  10 * SECOND,
  MINUTE,
  5 * MINUTE,
  30 * MINUTE,
  2 * HOUR,
  6 * HOUR,
  12 * HOUR,
] as const;

export const MAX_DELIVERY_ATTEMPTS = RETRY_DELAYS_MS.length + 1;

/**
 * Up to 20% either way, so deliveries that failed together do not all return together.
 * `failures` counts from 1. Null means no retry is left.
 */
export function retryDelayMs(failures: number, random: () => number = Math.random): number | null {
  const base = RETRY_DELAYS_MS[failures - 1];
  return base === undefined ? null : Math.round(base * (0.8 + random() * 0.4));
}
