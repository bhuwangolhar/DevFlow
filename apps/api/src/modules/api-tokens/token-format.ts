import { createHash, randomBytes } from 'node:crypto';
import { TOKEN_PREFIX } from '@devflow/shared';

const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
/** 62^43 is just over 2^256, so 32 bytes always fit. */
const BODY_LENGTH = 43;

export function base62(bytes: Buffer): string {
  let value = BigInt(`0x${bytes.toString('hex')}`);
  let out = '';
  while (value > 0n) {
    out = ALPHABET.charAt(Number(value % 62n)) + out;
    value /= 62n;
  }
  return out.padStart(BODY_LENGTH, '0');
}

export const newToken = (): string => `${TOKEN_PREFIX}${base62(randomBytes(32))}`;

/**
 * A fast hash is right here: the input has 256 bits of randomness, so it cannot be guessed.
 * Passwords are different and would need a slow hash.
 */
export const hashApiToken = (token: string): string =>
  createHash('sha256').update(token).digest('hex');

/** Enough to tell tokens apart in a list, useless for signing in. */
export const prefixOf = (token: string): string => token.slice(0, 8);
