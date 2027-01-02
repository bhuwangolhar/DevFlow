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

describe('sandbox content', () => {
  it('is seeded once, with a pull request a visitor can review', async () => {
    await seedDatabase(database.db);
    await seedDatabase(database.db);

    const { rows } = await database.pool.query(`
      select (select count(*)::int from issues) as issues,
             (select count(*)::int from pull_requests) as pulls,
             (select count(*)::int from pr_comments) as comments,
             (select count(*)::int from events) > 0 as has_events`);
    expect(rows).toEqual([{ issues: 4, pulls: 1, comments: 1, has_events: true }]);
  });

  it('can be removed by deleting the sandbox project, then seeded again', async () => {
    await seedDatabase(database.db);
    await database.pool.query("delete from projects where slug = 'sandbox'");
    await seedDatabase(database.db);
    const { rows } = await database.pool.query('select count(*)::int as n from issues');
    expect(rows).toEqual([{ n: 4 }]);
  });
});

describe('sandbox branch protection', () => {
  it('requires an approval and a passing check on main', async () => {
    await seedDatabase(database.db);
    const { rows } = await database.pool.query(
      'select branch_pattern, required_approvals, required_check_names from branch_protection_rules',
    );
    expect(rows).toEqual([
      { branch_pattern: 'main', required_approvals: 1, required_check_names: ['tests'] },
    ]);
  });
});
