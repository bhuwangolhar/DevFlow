import type { DbExecutor } from '../../common/unit-of-work';
import { createProjectsRepository } from './projects.repository';

/** What other modules may ask about a project, inside their own transaction. */
export function createProjectCatalog(db: DbExecutor) {
  const repository = createProjectsRepository(db);
  return {
    /** What outsiders are told about a project, in webhook bodies. */
    summary: async (projectId: string) => {
      const project = await repository.summary(projectId);
      if (!project) throw new Error('Project not found');
      return project;
    },
    /** Issues and pull requests share this sequence. */
    nextNumber: (projectId: string) => repository.incrementCounter(projectId),
    lockSequence: (projectId: string) => repository.lockCounter(projectId),
    listStates: (projectId: string) => repository.listStates(projectId),
    listLabels: (projectId: string) => repository.listLabels(projectId),
    defaultBranch: async (projectId: string) => {
      const branch = await repository.defaultBranch(projectId);
      if (!branch) throw new Error('Project not found');
      return branch;
    },
    /** Members whose role lets their review count. */
    writerIds: async (projectId: string) =>
      (await repository.listMembers(projectId))
        .filter((member) => member.role !== 'viewer')
        .map((member) => member.userId),
    memberIds: async (projectId: string) =>
      (await repository.listMembers(projectId)).map((member) => member.userId),
    isMember: async (projectId: string, userId: string) =>
      (await repository.findRole(projectId, userId)) !== undefined,
  };
}
