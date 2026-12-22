import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../app';
import { buildSilentLogger, buildTestEnv } from '../../test/helpers';
import { createHealthService } from './health.service';
import type { ReadinessCheck } from './index';

function buildApp(readinessChecks: ReadinessCheck[] = []) {
  return createApp({ env: buildTestEnv(), logger: buildSilentLogger(), readinessChecks });
}

describe('GET /api/health', () => {
  it('reports liveness without running any readiness check', async () => {
    let called = false;
    const app = buildApp([
      {
        name: 'db',
        check: () => {
          called = true;
          return Promise.resolve();
        },
      },
    ]);

    const res = await request(app).get('/api/health').expect(200);
    expect(res.body).toMatchObject({ status: 'ok' });
    expect(typeof (res.body as { uptimeSeconds: unknown }).uptimeSeconds).toBe('number');
    expect(res.headers['cache-control']).toBe('no-store');
    expect(called).toBe(false);
  });
});

describe('GET /api/ready', () => {
  it('is ready when there are no checks', async () => {
    const res = await request(buildApp()).get('/api/ready').expect(200);
    expect(res.body).toEqual({ status: 'ready', checks: {} });
  });

  it('is ready when every check passes', async () => {
    const app = buildApp([{ name: 'db', check: () => Promise.resolve() }]);
    const res = await request(app).get('/api/ready').expect(200);
    expect(res.body).toEqual({ status: 'ready', checks: { db: 'ok' } });
  });

  it('returns 503 when a check rejects', async () => {
    const app = buildApp([
      { name: 'db', check: () => Promise.reject(new Error('connection refused')) },
    ]);
    const res = await request(app).get('/api/ready').expect(503);
    expect(res.body).toEqual({ status: 'not_ready', checks: { db: 'fail' } });
  });
});

describe('health service', () => {
  it('fails a check that never settles once the timeout elapses', async () => {
    const service = createHealthService({
      readinessChecks: [{ name: 'slow', check: () => new Promise<void>(() => undefined) }],
      logger: buildSilentLogger(),
      checkTimeoutMs: 20,
    });
    await expect(service.getReadiness()).resolves.toEqual({
      ready: false,
      checks: { slow: 'fail' },
    });
  });
});
