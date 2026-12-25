import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestDatabase } from '../../test/database';
import { seedDatabase } from './seed-database';

const database = createTestDatabase();
beforeEach(() => database.reset());
afterAll(() => database.close());

async function counts() {
  const { rows } = await database.pool.query(`
    select (select count(*)::int from users) as users,
           (select count(*)::int from projects) as projects,
           (select count(*)::int from project_members) as members,
           (select count(*)::int from workflow_states) as states,
           (select count(*)::int from labels) as labels`);
  return rows[0] as Record<string, number>;
}

describe('seedDatabase', () => {
  it('creates one demo user per role and a sandbox project, idempotently', async () => {
    await seedDatabase(database.db);
    await seedDatabase(database.db);

    expect(await counts()).toEqual({ users: 4, projects: 1, members: 4, states: 3, labels: 3 });
  });

  it('does not reset the issue number counter', async () => {
    await seedDatabase(database.db);
    await database.pool.query('update project_counters set last_number = 7');
    await seedDatabase(database.db);

    const { rows } = await database.pool.query('select last_number from project_counters');
    expect(rows).toEqual([{ last_number: 7 }]);
  });
});
