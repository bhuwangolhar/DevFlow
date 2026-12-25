import type { ProjectRole, StateCategory } from '@devflow/shared';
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

export function createProjectsRepository(db: DbExecutor) {
  return {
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
