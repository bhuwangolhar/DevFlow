import { PROJECT_ROLES, STATE_CATEGORIES } from '@devflow/shared';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestDatabase } from '../../test/database';
import { createUsersRepository } from '../users';
import { createProjectsRepository } from './projects.repository';

const database = createTestDatabase();
const repository = createProjectsRepository(database.db);
const usersRepository = createUsersRepository(database.db);

beforeEach(() => database.reset());
afterAll(() => database.close());

async function createProject() {
  const owner = await usersRepository.upsertDemoUser({ login: 'o', displayName: 'O' });
  const project = await repository.upsertBySlug({
    ownerId: owner.id,
    slug: 'p',
    name: 'P',
    description: '',
  });
  return { owner, project };
}

describe('projects schema', () => {
  it('accepts every shared role and state category', async () => {
    const { owner, project } = await createProject();
    for (const role of PROJECT_ROLES) {
      await repository.upsertMember(project.id, owner.id, role);
    }
    for (const [position, category] of STATE_CATEGORIES.entries()) {
      await repository.addStateIfMissing({
        projectId: project.id,
        name: category,
        category,
        position,
      });
    }
  });

  it('rejects an unknown role', async () => {
    const { owner, project } = await createProject();
    await expect(
      database.pool.query(
        "insert into project_members (project_id, user_id, role) values ($1, $2, 'admin')",
        [project.id, owner.id],
      ),
    ).rejects.toMatchObject({ constraint: 'ck_project_members_role' });
  });

  it('cascades project deletion but refuses to delete an owner', async () => {
    const { owner, project } = await createProject();
    await repository.upsertMember(project.id, owner.id, 'owner');
    await repository.ensureCounter(project.id);

    await expect(
      database.pool.query('delete from users where id = $1', [owner.id]),
    ).rejects.toMatchObject({ constraint: 'fk_projects_owner_id' });

    await database.pool.query('delete from projects where id = $1', [project.id]);
    const { rows } = await database.pool.query(
      'select (select count(*) from project_members) + (select count(*) from project_counters) as n',
    );
    expect(rows).toEqual([{ n: '0' }]);
  });
});

describe('database image', () => {
  it('ships the pgvector extension needed by Step 30', async () => {
    const { rowCount } = await database.pool.query(
      "select 1 from pg_available_extensions where name = 'vector'",
    );
    expect(rowCount).toBe(1);
  });
});
