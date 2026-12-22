import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getTestDatabaseUrl, withDatabaseName } from '../test/database-url';
import { dropDatabase, ensureDatabase } from '../test/ensure-database';
import { runMigrations } from './run-migrations';

const url = withDatabaseName(getTestDatabaseUrl(), 'workhub_migrations_test');
const journalPath = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  'migrations/meta/_journal.json',
);

async function countApplied(): Promise<number | undefined> {
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    const { rows } = await client.query<{ count: number }>(
      'select count(*)::int as count from drizzle.__drizzle_migrations',
    );
    return rows[0]?.count;
  } finally {
    await client.end();
  }
}

async function countInJournal(): Promise<number> {
  const journal = JSON.parse(await readFile(journalPath, 'utf8')) as { entries: unknown[] };
  return journal.entries.length;
}

beforeAll(async () => {
  await dropDatabase(url);
  await ensureDatabase(url);
});
afterAll(() => dropDatabase(url));

describe('runMigrations', () => {
  it('applies each migration once when two instances boot together', async () => {
    await Promise.all([runMigrations(url), runMigrations(url)]);
    expect(await countApplied()).toBe(await countInJournal());
  });

  it('is a no-op when everything is already applied', async () => {
    await runMigrations(url);
    expect(await countApplied()).toBe(await countInJournal());
  });
});
