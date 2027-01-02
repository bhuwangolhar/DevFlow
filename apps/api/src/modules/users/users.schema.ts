import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  index,
  pgTable,
  primaryKey,
  text,
  unique,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { createdAt, id, updatedAt } from '../../common/db/columns';

export const users = pgTable(
  'users',
  {
    id: id(),
    // Null for demo users. GitHub ids fit safely in a JS number.
    githubId: bigint({ mode: 'number' }),
    // Not unique for GitHub users: a renamed or released login can be taken by someone else.
    login: text().notNull(),
    displayName: text().notNull(),
    avatarUrl: text(),
    email: text(),
    isDemo: boolean().notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    primaryKey({ name: 'pk_users', columns: [table.id] }),
    unique('uq_users_github_id').on(table.githubId),
    uniqueIndex('uq_users_demo_login')
      .on(table.login)
      .where(sql`${table.isDemo}`),
    index('idx_users_login_lower').on(sql`lower(${table.login})`),
    check('ck_users_identity', sql`${table.isDemo} or ${table.githubId} is not null`),
  ],
);
