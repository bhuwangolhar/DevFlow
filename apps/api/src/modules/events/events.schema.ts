import {
  bigint,
  foreignKey,
  index,
  jsonb,
  pgTable,
  primaryKey,
  text,
  uuid,
} from 'drizzle-orm/pg-core';
import { createdAt } from '../../common/db/columns';
import { projects } from '../projects/projects.schema';
import { users } from '../users/users.schema';

/** Append-only: a trigger rejects updates. */
export const events = pgTable(
  'events',
  {
    id: bigint({ mode: 'number' }).notNull().generatedAlwaysAsIdentity(),
    projectId: uuid().notNull(),
    actorId: uuid().notNull(),
    type: text().notNull(),
    entityType: text().notNull(),
    entityId: uuid().notNull(),
    payload: jsonb().notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    primaryKey({ name: 'pk_events', columns: [table.id] }),
    foreignKey({
      name: 'fk_events_project_id',
      columns: [table.projectId],
      foreignColumns: [projects.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'fk_events_actor_id',
      columns: [table.actorId],
      foreignColumns: [users.id],
    }),
    index('idx_events_project_id_id').on(table.projectId, table.id),
    index('idx_events_actor_id').on(table.actorId),
  ],
);
