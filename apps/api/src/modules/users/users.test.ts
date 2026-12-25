import { setTimeout as sleep } from 'node:timers/promises';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { toLogSafeError } from '../../common/errors/log-safe-error';
import { createUnitOfWork } from '../../common/unit-of-work';
import { createTestDatabase } from '../../test/database';
import { buildCapturingLogger } from '../../test/helpers';
import { createUsersRepository } from './users.repository';
import { users } from './users.schema';

const database = createTestDatabase();
const repository = createUsersRepository(database.db);
const unitOfWork = createUnitOfWork(database.db);
const demo = { login: 'demo', displayName: 'Demo' };

beforeEach(() => database.reset());
afterAll(() => database.close());

describe('users repository', () => {
  it('updates the same demo user and lets the trigger advance updated_at', async () => {
    const first = await repository.upsertDemoUser(demo);
    await sleep(10);
    const second = await repository.upsertDemoUser({ ...demo, displayName: 'Renamed' });

    expect(second.id).toBe(first.id);
    expect(second.displayName).toBe('Renamed');
    expect(second.updatedAt.getTime()).toBeGreaterThan(first.updatedAt.getTime());
  });

  it('allows a GitHub user to share a login with a demo user', async () => {
    await repository.upsertDemoUser(demo);
    await expect(database.db.insert(users).values({ ...demo, githubId: 1 })).resolves.toBeDefined();
  });

  it('rejects a real user without a GitHub id', async () => {
    await expect(database.db.insert(users).values(demo)).rejects.toMatchObject({
      cause: { code: '23514', constraint: 'ck_users_identity' },
    });
  });
});

describe('unit of work', () => {
  it('rolls back when the callback throws', async () => {
    await expect(
      unitOfWork(async (tx) => {
        await createUsersRepository(tx).upsertDemoUser(demo);
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    await expect(database.db.select().from(users)).resolves.toEqual([]);
  });
});

describe('log-safe database errors', () => {
  it('keeps parameter values out of the logs', async () => {
    const insert = () =>
      database.db.insert(users).values({ login: 'x', displayName: 'secret-value', githubId: 1 });
    await insert();
    const error: unknown = await insert().catch((reason: unknown) => reason);
    expect(String(error)).toContain('secret-value');

    const { logger, lines } = buildCapturingLogger();
    logger.error({ err: toLogSafeError(error) }, 'query failed');

    const output = lines.join('');
    expect(output).not.toContain('secret-value');
    expect(output).toContain('uq_users_github_id');
  });
});
