import type { User } from '@devflow/shared';
import type { DbExecutor } from '../../common/unit-of-work';
import { createUsersRepository, type GitHubUserInput, type UserRow } from './users.repository';

function toDto(row: UserRow): User {
  const { id, login, displayName, avatarUrl, email, isDemo } = row;
  return { id, login, displayName, avatarUrl, email, isDemo };
}

export function createUsersService(db: DbExecutor) {
  const repository = createUsersRepository(db);
  return {
    async findById(id: string): Promise<User | undefined> {
      const row = await repository.findById(id);
      return row && toDto(row);
    },
    async findByIds(ids: string[]): Promise<User[]> {
      return (await repository.findByIds(ids)).map(toDto);
    },
    async findByLogin(login: string, isDemo: boolean): Promise<User | undefined> {
      const row = await repository.findByLogin(login, isDemo);
      return row && toDto(row);
    },
    async findDemoByLogin(login: string): Promise<User | undefined> {
      const row = await repository.findDemoByLogin(login);
      return row && toDto(row);
    },
    async findOrCreateByGitHub(input: GitHubUserInput): Promise<User> {
      return toDto(await repository.upsertGitHubUser(input));
    },
  };
}
