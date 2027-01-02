/**
 * The real worker process, sent a real SIGTERM while it is in the middle of work.
 * Windows has no SIGTERM to deliver (the process is simply killed), so it is skipped there.
 */
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSecurityFixtures } from '../security/fixtures';
import { createTestDatabase } from '../test/database';
import { getTestDatabaseUrl } from '../test/database-url';
import { buildTestEnv } from '../test/helpers';

const database = createTestDatabase();
beforeEach(() => database.reset());
afterAll(() => database.close());

const statuses = async () => {
  const { rows } = await database.pool.query<{ status: string }>(
    'select status from webhook_deliveries order by status',
  );
  return rows.map((row) => row.status);
};

describe.skipIf(process.platform === 'win32')('SIGTERM during work', () => {
  it('finishes the jobs in hand, starts no new one and exits 0', async () => {
    const waiting: ServerResponse[] = [];
    const server = createServer((req, res) => {
      req.resume();
      waiting.push(res);
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;

    const fx = await createSecurityFixtures(database.db, {
      ALLOW_PRIVATE_WEBHOOK_TARGETS: true,
    });
    const base = `/api/v1/projects/${fx.project.id}`;
    await fx
      .call('POST', `${base}/webhooks`, fx.owner.auth)
      .send({ url: `http://127.0.0.1:${String(port)}/`, eventTypes: ['issue.created'] })
      .expect(201);
    for (const title of ['one', 'two', 'three']) {
      await fx.call('POST', `${base}/issues`, fx.owner.auth).send({ title }).expect(201);
    }
    await database.pool.query("delete from jobs where type <> 'webhook.deliver'");

    const env = buildTestEnv();
    const worker = spawn(
      process.execPath,
      ['--import', 'tsx', fileURLToPath(new URL('../worker.ts', import.meta.url))],
      {
        env: {
          ...process.env,
          NODE_ENV: 'test',
          LOG_LEVEL: 'silent',
          DATABASE_URL: getTestDatabaseUrl(),
          JWT_ACCESS_SECRET: env.JWT_ACCESS_SECRET,
          COOKIE_SECRET: env.COOKIE_SECRET,
          ENCRYPTION_KEY: env.ENCRYPTION_KEY,
          ALLOW_PRIVATE_WEBHOOK_TARGETS: 'true',
          JOB_POLL_MS: '100',
        },
        stdio: ['ignore', 'inherit', 'inherit'],
      },
    );
    const exited = once(worker, 'exit');

    try {
      // Two slots, so two requests are in flight and the third job waits.
      await vi.waitFor(() => expect(waiting).toHaveLength(2), { timeout: 15_000 });
      worker.kill('SIGTERM');
      await new Promise((resolve) => setTimeout(resolve, 300));
      expect(worker.exitCode).toBeNull();
      for (const res of waiting) res.end('ok');

      expect(await exited).toEqual([0, null]);
      expect(await statuses()).toEqual(['pending', 'succeeded', 'succeeded']);
      expect(waiting).toHaveLength(2);
    } finally {
      worker.kill('SIGKILL');
      server.closeAllConnections();
      server.close();
    }
  }, 30_000);
});
