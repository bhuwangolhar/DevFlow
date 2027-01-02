import type { CreateLabel, Label, UpdateLabel } from '@devflow/shared';
import { ConflictError, NotFoundError } from '../../common/errors/app-error';
import { isUniqueViolation } from '../../common/errors/db-errors';
import type { Database } from '../../db/client';
import { createProjectsRepository } from './projects.repository';

const taken = () => new ConflictError('A label with that name already exists');
const missing = () => new NotFoundError('Label not found');

export function createLabelsService(db: Database) {
  const repository = createProjectsRepository(db);
  return {
    list: (projectId: string): Promise<Label[]> => repository.listLabels(projectId),

    async create(projectId: string, input: CreateLabel): Promise<Label> {
      const label = await repository.insertLabel({ projectId, ...input });
      if (!label) throw taken();
      return label;
    },

    async update(projectId: string, labelId: string, patch: UpdateLabel): Promise<Label> {
      const label = await repository
        .updateLabel(projectId, labelId, patch)
        .catch((error: unknown) => {
          throw isUniqueViolation(error) ? taken() : error;
        });
      if (!label) throw missing();
      return label;
    },

    async remove(projectId: string, labelId: string): Promise<void> {
      if (!(await repository.deleteLabel(projectId, labelId))) throw missing();
    },
  };
}

export type LabelsService = ReturnType<typeof createLabelsService>;
