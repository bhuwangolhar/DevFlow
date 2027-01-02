import type { DbExecutor } from '../../common/unit-of-work';
import { createProjectsRepository } from './projects.repository';

/** What other modules may ask about a project, inside their own transaction. */
export function createProjectCatalog(db: DbExecutor) {
  const repository = createProjectsRepository(db);
  return {
    /** Issues and pull requests share this sequence. */
    nextNumber: (projectId: string) => repository.incrementCounter(projectId),
    lockSequence: (projectId: string) => repository.lockCounter(projectId),
    listStates: (projectId: string) => repository.listStates(projectId),
    listLabels: (projectId: string) => repository.listLabels(projectId),
    isMember: async (projectId: string, userId: string) =>
      (await repository.findRole(projectId, userId)) !== undefined,
  };
}
