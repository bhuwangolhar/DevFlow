import { createHmac } from 'node:crypto';

/**
 * The timestamp is signed with the body, so a receiver can refuse old requests
 * and nobody can give a captured body a fresh timestamp.
 */
export function signPayload(secret: string, timestamp: string, body: string): string {
  const digest = createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');
  return `sha256=${digest}`;
}
