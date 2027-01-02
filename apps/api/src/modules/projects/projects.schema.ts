import { PROJECT_ROLES, STATE_CATEGORIES } from '@devflow/shared';
import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { createdAt, id, updatedAt } from '../../common/db/columns';
import { users } from '../users/users.schema';

export const projects = pgTable(
  'projects',
  {
    id: id(),
    ownerId: uuid().notNull(),
    slug: text().notNull(),
    name: text().notNull(),
    description: text().notNull().default(''),
    defaultBranch: text().notNull().default('main'),
    repoUrl: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    primaryKey({ name: 'pk_projects', columns: [table.id] }),
    foreignKey({
      name: 'fk_projects_owner_id',
      columns: [table.ownerId],
      foreignColumns: [users.id],
    }).onDelete('restrict'),
    unique('uq_projects_slug').on(table.slug),
    index('idx_projects_owner_id').on(table.ownerId),
    check('ck_projects_slug_format', sql`${table.slug} ~ '^[a-z0-9]+(-[a-z0-9]+)*$'`),
    check('ck_projects_name_not_blank', sql`length(trim(${table.name})) > 0`),
  ],
);

export const projectMembers = pgTable(
  'project_members',
  {
    projectId: uuid().notNull(),
    userId: uuid().notNull(),
    role: text({ enum: PROJECT_ROLES }).notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    primaryKey({ name: 'pk_project_members', columns: [table.projectId, table.userId] }),
    foreignKey({
      name: 'fk_project_members_project_id',
      columns: [table.projectId],
      foreignColumns: [projects.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'fk_project_members_user_id',
      columns: [table.userId],
      foreignColumns: [users.id],
    }).onDelete('cascade'),
    // project_id is already covered by the primary key.
    index('idx_project_members_user_id').on(table.userId),
    check(
      'ck_project_members_role',
      sql`${table.role} in ('owner', 'maintainer', 'contributor', 'viewer')`,
    ),
  ],
);

export const projectCounters = pgTable(
  'project_counters',
  {
    projectId: uuid().notNull(),
    lastNumber: integer().notNull().default(0),
  },
  (table) => [
    primaryKey({ name: 'pk_project_counters', columns: [table.projectId] }),
    foreignKey({
      name: 'fk_project_counters_project_id',
      columns: [table.projectId],
      foreignColumns: [projects.id],
    }).onDelete('cascade'),
    check('ck_project_counters_last_number', sql`${table.lastNumber} >= 0`),
  ],
);

export const workflowStates = pgTable(
  'workflow_states',
  {
    id: id(),
    projectId: uuid().notNull(),
    name: text().notNull(),
    category: text({ enum: STATE_CATEGORIES }).notNull(),
    position: integer().notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    primaryKey({ name: 'pk_workflow_states', columns: [table.id] }),
    foreignKey({
      name: 'fk_workflow_states_project_id',
      columns: [table.projectId],
      foreignColumns: [projects.id],
    }).onDelete('cascade'),
    // Its index also covers the project_id foreign key.
    unique('uq_workflow_states_project_id_name').on(table.projectId, table.name),
    // Target of the composite foreign key on issues.
    unique('uq_workflow_states_project_id_id').on(table.projectId, table.id),
    check('ck_workflow_states_category', sql`${table.category} in ('todo', 'in_progress', 'done')`),
    check('ck_workflow_states_position', sql`${table.position} >= 0`),
  ],
);

export const labels = pgTable(
  'labels',
  {
    id: id(),
    projectId: uuid().notNull(),
    name: text().notNull(),
    color: text().notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    primaryKey({ name: 'pk_labels', columns: [table.id] }),
    foreignKey({
      name: 'fk_labels_project_id',
      columns: [table.projectId],
      foreignColumns: [projects.id],
    }).onDelete('cascade'),
    unique('uq_labels_project_id_name').on(table.projectId, table.name),
    check('ck_labels_color', sql`${table.color} ~ '^#[0-9a-f]{6}$'`),
  ],
);
