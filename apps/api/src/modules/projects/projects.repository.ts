import type { AssignableRole, ProjectRole, StateCategory } from '@devflow/shared';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import type { DbExecutor } from '../../common/unit-of-work';
import {
  labels,
  projectCounters,
  projectMembers,
  projects,
  workflowStates,
} from './projects.schema';

export interface ProjectInput {
  ownerId: string;
  slug: string;
  name: string;
  description: string;
}

export type ProjectRow = typeof projects.$inferSelect;

export interface NewProject extends ProjectInput {
  defaultBranch: string;
  repoUrl: string | null;
}

export type ProjectPatch = Partial<
  Pick<NewProject, 'name' | 'description' | 'defaultBranch' | 'repoUrl'>
>;

const isMembership = (projectId: string, userId: string) =>
  and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, userId));

export function createProjectsRepository(db: DbExecutor) {
  return {
    /** Returns undefined when the slug is taken. */
    async insert(input: NewProject): Promise<ProjectRow | undefined> {
      const rows = await db
        .insert(projects)
        .values(input)
        .onConflictDoNothing({ target: projects.slug })
        .returning();
      return rows[0];
    },

    async update(projectId: string, patch: ProjectPatch): Promise<ProjectRow | undefined> {
      const rows = await db
        .update(projects)
        .set(patch)
        .where(eq(projects.id, projectId))
        .returning();
      return rows[0];
    },

    async listForUser(userId: string): Promise<{ project: ProjectRow; role: ProjectRole }[]> {
      return db
        .select({ project: projects, role: projectMembers.role })
        .from(projectMembers)
        .innerJoin(projects, eq(projects.id, projectMembers.projectId))
        .where(eq(projectMembers.userId, userId))
        .orderBy(desc(projects.createdAt), desc(projects.id));
    },

    async findForUser(
      projectId: string,
      userId: string,
    ): Promise<{ project: ProjectRow; role: ProjectRole } | undefined> {
      const rows = await db
        .select({ project: projects, role: projectMembers.role })
        .from(projectMembers)
        .innerJoin(projects, eq(projects.id, projectMembers.projectId))
        .where(isMembership(projectId, userId));
      return rows[0];
    },

    async findRole(projectId: string, userId: string): Promise<ProjectRole | undefined> {
      const rows = await db
        .select({ role: projectMembers.role })
        .from(projectMembers)
        .where(isMembership(projectId, userId));
      return rows[0]?.role;
    },

    async summary(
      projectId: string,
    ): Promise<Pick<ProjectRow, 'id' | 'slug' | 'name'> | undefined> {
      const rows = await db
        .select({ id: projects.id, slug: projects.slug, name: projects.name })
        .from(projects)
        .where(eq(projects.id, projectId));
      return rows[0];
    },

    /** Also locks the counter row until the transaction ends. */
    async incrementCounter(projectId: string): Promise<number> {
      const rows = await db
        .update(projectCounters)
        .set({ lastNumber: sql`${projectCounters.lastNumber} + 1` })
        .where(eq(projectCounters.projectId, projectId))
        .returning({ number: projectCounters.lastNumber });
      const row = rows[0];
      if (!row) throw new Error('Project has no counter');
      return row.number;
    },

    async lastNumber(projectId: string): Promise<number | undefined> {
      const rows = await db
        .select({ lastNumber: projectCounters.lastNumber })
        .from(projectCounters)
        .where(eq(projectCounters.projectId, projectId));
      return rows[0]?.lastNumber;
    },

    async lockCounter(projectId: string): Promise<void> {
      await db
        .select()
        .from(projectCounters)
        .where(eq(projectCounters.projectId, projectId))
        .for('update');
    },

    async defaultBranch(projectId: string): Promise<string | undefined> {
      const rows = await db
        .select({ branch: projects.defaultBranch })
        .from(projects)
        .where(eq(projects.id, projectId));
      return rows[0]?.branch;
    },

    async listStates(projectId: string) {
      return db
        .select()
        .from(workflowStates)
        .where(eq(workflowStates.projectId, projectId))
        .orderBy(asc(workflowStates.position), asc(workflowStates.createdAt));
    },

    /** Returns undefined when the name is taken. */
    async insertState(input: {
      projectId: string;
      name: string;
      category: StateCategory;
      position: number;
    }) {
      const rows = await db.insert(workflowStates).values(input).onConflictDoNothing().returning();
      return rows[0];
    },

    async updateState(
      projectId: string,
      stateId: string,
      patch: { name?: string | undefined; position?: number },
    ): Promise<void> {
      await db
        .update(workflowStates)
        .set(patch)
        .where(and(eq(workflowStates.projectId, projectId), eq(workflowStates.id, stateId)));
    },

    async deleteState(projectId: string, stateId: string): Promise<void> {
      await db
        .delete(workflowStates)
        .where(and(eq(workflowStates.projectId, projectId), eq(workflowStates.id, stateId)));
    },

    async listLabels(projectId: string) {
      return db
        .select({ id: labels.id, name: labels.name, color: labels.color })
        .from(labels)
        .where(eq(labels.projectId, projectId))
        .orderBy(asc(labels.name));
    },

    /** Returns undefined when the name is taken. */
    async insertLabel(input: { projectId: string; name: string; color: string }) {
      const rows = await db
        .insert(labels)
        .values(input)
        .onConflictDoNothing()
        .returning({ id: labels.id, name: labels.name, color: labels.color });
      return rows[0];
    },

    async updateLabel(
      projectId: string,
      labelId: string,
      patch: { name?: string | undefined; color?: string | undefined },
    ) {
      const rows = await db
        .update(labels)
        .set(patch)
        .where(and(eq(labels.projectId, projectId), eq(labels.id, labelId)))
        .returning({ id: labels.id, name: labels.name, color: labels.color });
      return rows[0];
    },

    async deleteLabel(projectId: string, labelId: string): Promise<boolean> {
      const rows = await db
        .delete(labels)
        .where(and(eq(labels.projectId, projectId), eq(labels.id, labelId)))
        .returning({ id: labels.id });
      return rows.length > 0;
    },

    async listMembers(projectId: string): Promise<{ userId: string; role: ProjectRole }[]> {
      return db
        .select({ userId: projectMembers.userId, role: projectMembers.role })
        .from(projectMembers)
        .where(eq(projectMembers.projectId, projectId))
        .orderBy(asc(projectMembers.createdAt), asc(projectMembers.userId));
    },

    /** Returns false when the user is already a member. */
    async addMember(projectId: string, userId: string, role: ProjectRole): Promise<boolean> {
      const rows = await db
        .insert(projectMembers)
        .values({ projectId, userId, role })
        .onConflictDoNothing()
        .returning();
      return rows.length > 0;
    },

    async updateRole(projectId: string, userId: string, role: AssignableRole): Promise<void> {
      await db.update(projectMembers).set({ role }).where(isMembership(projectId, userId));
    },

    async removeMember(projectId: string, userId: string): Promise<void> {
      await db.delete(projectMembers).where(isMembership(projectId, userId));
    },

    async upsertBySlug(input: ProjectInput) {
      const rows = await db
        .insert(projects)
        .values(input)
        .onConflictDoUpdate({
          target: projects.slug,
          set: { name: input.name, description: input.description },
        })
        .returning();
      const row = rows[0];
      if (!row) throw new Error('Upsert returned no row');
      return row;
    },

    async upsertMember(projectId: string, userId: string, role: ProjectRole): Promise<void> {
      await db
        .insert(projectMembers)
        .values({ projectId, userId, role })
        .onConflictDoUpdate({
          target: [projectMembers.projectId, projectMembers.userId],
          set: { role },
        });
    },

    /** Never resets an existing counter: that would hand out used numbers again. */
    async ensureCounter(projectId: string): Promise<void> {
      await db.insert(projectCounters).values({ projectId }).onConflictDoNothing();
    },

    async addStateIfMissing(state: {
      projectId: string;
      name: string;
      category: StateCategory;
      position: number;
    }): Promise<void> {
      await db.insert(workflowStates).values(state).onConflictDoNothing();
    },

    async addLabelIfMissing(label: {
      projectId: string;
      name: string;
      color: string;
    }): Promise<void> {
      await db.insert(labels).values(label).onConflictDoNothing();
    },
  };
}
