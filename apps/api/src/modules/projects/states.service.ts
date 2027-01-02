import {
  MAX_WORKFLOW_STATES,
  type CreateState,
  type UpdateState,
  type WorkflowState,
} from '@devflow/shared';
import { isForeignKeyViolation, isUniqueViolation } from '../../common/errors/db-errors';
import { ConflictError, NotFoundError, UnprocessableError } from '../../common/errors/app-error';
import { createUnitOfWork } from '../../common/unit-of-work';
import type { Database } from '../../db/client';
import { createProjectsRepository } from './projects.repository';

const toDto = ({ id, name, category, position }: WorkflowState): WorkflowState => ({
  id,
  name,
  category,
  position,
});

const taken = () => new ConflictError('A state with that name already exists');
const missing = () => new NotFoundError('State not found');

export function createStatesService(db: Database) {
  const unitOfWork = createUnitOfWork(db);

  return {
    async list(projectId: string): Promise<WorkflowState[]> {
      return (await createProjectsRepository(db).listStates(projectId)).map(toDto);
    },

    create(projectId: string, input: CreateState): Promise<WorkflowState> {
      return unitOfWork(async (tx) => {
        const repository = createProjectsRepository(tx);
        // Serialises state changes (and card moves) within one project.
        await repository.lockCounter(projectId);
        const states = await repository.listStates(projectId);
        if (states.length >= MAX_WORKFLOW_STATES) {
          throw new UnprocessableError(
            `A project can have at most ${String(MAX_WORKFLOW_STATES)} states`,
          );
        }
        const position = Math.max(-1, ...states.map((state) => state.position)) + 1;
        const row = await repository.insertState({ projectId, position, ...input });
        if (!row) throw taken();
        return toDto(row);
      });
    },

    update(projectId: string, stateId: string, input: UpdateState): Promise<WorkflowState> {
      return unitOfWork(async (tx) => {
        const repository = createProjectsRepository(tx);
        await repository.lockCounter(projectId);
        const states = await repository.listStates(projectId);
        const current = states.find((state) => state.id === stateId);
        if (!current) throw missing();

        if (input.name !== undefined) {
          await repository.updateState(projectId, stateId, { name: input.name });
        }
        if (input.position !== undefined) {
          const order = states.filter((state) => state.id !== stateId);
          order.splice(Math.min(input.position, order.length), 0, current);
          for (const [position, state] of order.entries()) {
            await repository.updateState(projectId, state.id, { position });
          }
        }
        const updated = (await repository.listStates(projectId)).find((s) => s.id === stateId);
        if (!updated) throw missing();
        return toDto(updated);
      }).catch((error: unknown) => {
        throw isUniqueViolation(error) ? taken() : error;
      });
    },

    async remove(projectId: string, stateId: string): Promise<void> {
      await unitOfWork(async (tx) => {
        const repository = createProjectsRepository(tx);
        await repository.lockCounter(projectId);
        const states = await repository.listStates(projectId);
        const current = states.find((state) => state.id === stateId);
        if (!current) throw missing();
        if (states.filter((state) => state.category === current.category).length === 1) {
          throw new UnprocessableError(`A project needs at least one ${current.category} state`);
        }
        await repository.deleteState(projectId, stateId);
      }).catch((error: unknown) => {
        // Issues still point at it; the foreign key is the source of truth.
        throw isForeignKeyViolation(error)
          ? new ConflictError('Move its issues to another state first')
          : error;
      });
    },
  };
}

export type StatesService = ReturnType<typeof createStatesService>;
