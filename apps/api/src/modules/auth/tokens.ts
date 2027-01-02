import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { z } from 'zod';

const ISSUER = 'devflow';
const AUDIENCE = 'devflow-web';
const ACCESS_TTL_SECONDS = 15 * 60;

export const randomToken = (): string => randomBytes(32).toString('base64url');

/** A fast hash is enough for 256-bit random values; passwords would need argon2. */
export const hashToken = (token: string): string =>
  createHash('sha256').update(token).digest('hex');

export function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function signAccessToken(userId: string, secret: string): string {
  return jwt.sign({}, secret, {
    algorithm: 'HS256',
    expiresIn: ACCESS_TTL_SECONDS,
    issuer: ISSUER,
    audience: AUDIENCE,
    subject: userId,
  });
}

const claimsSchema = z.object({ sub: z.uuid(), exp: z.number() });

/** Returns undefined for any invalid or expired token. */
export function verifySession(token: string, secret: string) {
  try {
    const payload = jwt.verify(token, secret, {
      // Pinned so the token cannot choose its own algorithm.
      algorithms: ['HS256'],
      issuer: ISSUER,
      audience: AUDIENCE,
    });
    const { sub, exp } = claimsSchema.parse(payload);
    return { userId: sub, expiresAt: exp * 1000 };
  } catch {
    return undefined;
  }
}

export const verifyAccessToken = (token: string, secret: string): string | undefined =>
  verifySession(token, secret)?.userId;
