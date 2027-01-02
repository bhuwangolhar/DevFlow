import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import type { DbExecutor } from '../../common/unit-of-work';
import { users } from './users.schema';

export interface DemoUserInput {
  login: string;
  displayName: string;
}

export type UserRow = typeof users.$inferSelect;

export interface GitHubUserInput {
  githubId: number;
  login: string;
  displayName: string;
  avatarUrl: string | null;
  email: string | null;
}

export function createUsersRepository(db: DbExecutor) {
  return {
    async findById(id: string): Promise<UserRow | undefined> {
      const rows = await db.select().from(users).where(eq(users.id, id)).limit(1);
      return rows[0];
    },

    async findByIds(ids: string[]): Promise<UserRow[]> {
      if (ids.length === 0) return [];
      return db.select().from(users).where(inArray(users.id, ids));
    },

    /**
     * Logins are not unique: a renamed account keeps its old login here until its next sign-in.
     * The most recently updated row is the current holder as far as we know.
     */
    async findByLogin(login: string, isDemo: boolean): Promise<UserRow | undefined> {
      const rows = await db
        .select()
        .from(users)
        .where(and(sql`lower(${users.login}) = lower(${login})`, eq(users.isDemo, isDemo)))
        .orderBy(desc(users.updatedAt))
        .limit(1);
      return rows[0];
    },

    async findDemoByLogin(login: string): Promise<UserRow | undefined> {
      const rows = await db
        .select()
        .from(users)
        .where(and(eq(users.login, login), eq(users.isDemo, true)))
        .limit(1);
      return rows[0];
    },

    /** One atomic statement, so two simultaneous first sign-ins cannot create two users. */
    async upsertGitHubUser(input: GitHubUserInput): Promise<UserRow> {
      const { login, displayName, avatarUrl, email } = input;
      const rows = await db
        .insert(users)
        .values(input)
        .onConflictDoUpdate({
          target: users.githubId,
          // A failed email lookup must not erase the stored address.
          set: { login, displayName, avatarUrl, ...(email === null ? {} : { email }) },
        })
        .returning();
      const row = rows[0];
      if (!row) throw new Error('Upsert returned no row');
      return row;
    },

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
