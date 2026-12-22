import { createServer } from 'node:http';
import request from 'supertest';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app';
import { createShutdownHandler } from '../common/shutdown';
import { createTestDatabase } from '../test/database';
import { getTestDatabaseUrl } from '../test/database-url';
import { buildSilentLogger, buildTestEnv } from '../test/helpers';
import { createPool } from './client';
import { createDatabaseReadinessCheck } from './readiness';

const database = createTestDatabase();
const logger = buildSilentLogger();
afterAll(() => database.close());

describe('database readiness', () => {
  it('is ready when Postgres answers', async () => {
    const app = createApp({
      env: buildTestEnv(),
      logger,
      readinessChecks: [createDatabaseReadinessCheck(database.pool)],
    });
    const res = await request(app).get('/api/ready').expect(200);
    expect(res.body).toEqual({ status: 'ready', checks: { database: 'ok' } });
  });

  it('returns 503 but stays live when Postgres is unreachable', async () => {
    const pool = createPool({
      connectionString: 'postgresql://u:p@127.0.0.1:1/x_test',
      max: 1,
      logger,
    });
    const app = createApp({
      env: buildTestEnv(),
      logger,
      readinessChecks: [createDatabaseReadinessCheck(pool)],
    });

    const res = await request(app).get('/api/ready').expect(503);
    expect(res.body).toEqual({ status: 'not_ready', checks: { database: 'fail' } });
    await request(app).get('/api/health').expect(200);
    await pool.end();
  });
});

describe('pool shutdown', () => {
  it('closes the pool through the shutdown handler', async () => {
    const pool = createPool({ connectionString: getTestDatabaseUrl(), max: 1, logger });
    await pool.query('select 1');
    const server = createServer();
    await new Promise<void>((resolve) => {
      server.listen(0, resolve);
    });
    const exit = vi.fn<(code: number) => void>();
    const shutdown = createShutdownHandler({
      server,
      logger,
      exit,
      cleanups: [() => pool.end()],
    });

    await shutdown('SIGTERM');

    await expect(pool.query('select 1')).rejects.toThrow(/after calling end/);
    expect(exit).toHaveBeenCalledExactlyOnceWith(0);
  });
});
