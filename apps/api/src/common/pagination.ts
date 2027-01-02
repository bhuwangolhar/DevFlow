import { z } from 'zod';
import { ValidationError } from './errors/app-error';

// createdAt is an ISO string with microseconds: a JS Date would drop them and skip rows.
const cursorSchema = z.object({ createdAt: z.iso.datetime(), id: z.uuid() });
export type Cursor = z.infer<typeof cursorSchema>;

export function encodeCursor(cursor: Cursor): string {
  return Buffer.from(JSON.stringify(cursor)).toString('base64url');
}

export function decodeCursor(value: string): Cursor {
  try {
    return cursorSchema.parse(JSON.parse(Buffer.from(value, 'base64url').toString()));
  } catch {
    throw new ValidationError([{ location: 'query', path: 'cursor', message: 'Invalid cursor' }]);
  }
}
