const BASE_MS = 5_000;
const MAX_MS = 60 * 60 * 1000;

/**
 * Exponential with "equal jitter": between half and all of 5 s, 10 s, 20 s ... up to 1 hour.
 * The randomness stops jobs that failed together from retrying together.
 */
export function backoffMs(attempts: number, random: () => number = Math.random): number {
  const ceiling = Math.min(BASE_MS * 2 ** (attempts - 1), MAX_MS);
  return Math.round(ceiling / 2 + random() * (ceiling / 2));
}
