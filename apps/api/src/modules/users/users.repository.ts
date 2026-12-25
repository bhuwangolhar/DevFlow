import { sql } from 'drizzle-orm';
import type { DbExecutor } from '../../common/unit-of-work';
import { users } from './users.schema';

export interface DemoUserInput {
  login: string;
  displayName: string;
}

export function createUsersRepository(db: DbExecutor) {
  return {
    async upsertDemoUser({ login, displayName }: DemoUserInput) {
      const rows = await db
        .insert(users)
        .values({ login, displayName, isDemo: true })
        .onConflictDoUpdate({
          target: users.login,
          targetWhere: sql`${users.isDemo}`,
          set: { displayName },
        })
        .returning();
      const row = rows[0];
      if (!row) throw new Error('Upsert returned no row');
      return row;
    },
  };
}
