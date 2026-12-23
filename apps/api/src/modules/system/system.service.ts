import { NotFoundError } from '../../common/errors/app-error';
import type { SystemRepository } from './system.repository';

export function createSystemService(repository: SystemRepository) {
  return {
    async getMetadata(key: string) {
      const row = await repository.findByKey(key);
      if (!row) throw new NotFoundError('Metadata not found');
      return row;
    },
  };
}

export type SystemService = ReturnType<typeof createSystemService>;
