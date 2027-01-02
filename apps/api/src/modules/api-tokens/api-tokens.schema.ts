import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { createdAt, id } from '../../common/db/columns';
import { users } from '../users/users.schema';

export const apiTokens = pgTable(
  'api_tokens',
  {
    id: id(),
    userId: uuid().notNull(),
    name: text().notNull(),
    tokenPrefix: text().notNull(),
    tokenHash: text().notNull(),
    scopes: text().array().notNull(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    lastUsedAt: timestamp({ withTimezone: true }),
    revokedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
  },
  (table) => [
    primaryKey({ name: 'pk_api_tokens', columns: [table.id] }),
    foreignKey({
      name: 'fk_api_tokens_user_id',
      columns: [table.userId],
      foreignColumns: [users.id],
    }).onDelete('cascade'),
    unique('uq_api_tokens_token_hash').on(table.tokenHash),
    index('idx_api_tokens_user_id').on(table.userId),
    check(
      'ck_api_tokens_scopes',
      sql`cardinality(${table.scopes}) > 0 and ${table.scopes} <@ array['issues:read', 'issues:write', 'pulls:read', 'pulls:write', 'checks:write']`,
    ),
  ],
);
