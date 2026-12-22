import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestDatabase } from '../../test/database';
import { seedDatabase } from './seed-database';

const database = createTestDatabase();
beforeEach(() => database.reset());
afterAll(() => database.close());

describe('seedDatabase', () => {
  it('is idempotent', async () => {
    await seedDatabase(database.db);
    await seedDatabase(database.db);

    const { rows } = await database.pool.query('select key, value from app_metadata');
    expect(rows).toEqual([{ key: 'seed.version', value: '1' }]);
  });
});
