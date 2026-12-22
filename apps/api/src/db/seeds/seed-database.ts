import { createUnitOfWork } from '../../common/unit-of-work';
import { createSystemRepository } from '../../modules/system';
import type { Database } from '../client';

/** Idempotent: safe to run any number of times. */
export async function seedDatabase(db: Database): Promise<void> {
  const unitOfWork = createUnitOfWork(db);
  await unitOfWork(async (tx) => {
    await createSystemRepository(tx).upsert('seed.version', '1');
  });
}
