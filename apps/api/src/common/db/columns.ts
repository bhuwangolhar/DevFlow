import { timestamp, uuid } from 'drizzle-orm/pg-core';

export const id = () => uuid().notNull().defaultRandom();
export const createdAt = () => timestamp({ withTimezone: true }).notNull().defaultNow();
/** Kept current by the set_updated_at() trigger, not by application code. */
export const updatedAt = () => timestamp({ withTimezone: true }).notNull().defaultNow();
