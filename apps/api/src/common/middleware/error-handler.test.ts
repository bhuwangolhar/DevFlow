import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { buildSilentLogger } from '../../test/helpers';
import { NotFoundError } from '../errors/app-error';
import { errorHandler } from './error-handler';
import { createHttpLogger } from './http-logger';

interface ErrorBody {
  error: { code: string; message: string; details: Record<string, unknown>; requestId: string };
}

function buildApp() {
  const app = express();
  app.use(createHttpLogger(buildSilentLogger()));
  app.get('/app-error', () => {
    throw new NotFoundError('Widget not found', { id: 'w1' });
  });
  app.get('/sync-boom', () => {
    throw new Error('password=hunter2 leaked from the database layer');
  });
  app.get('/async-boom', async () => {
    await Promise.resolve();
    throw new Error('async failure with secret=abc');
  });
  app.use(errorHandler);
  return app;
}

describe('errorHandler', () => {
  it('serialises an AppError with its status, code and details', async () => {
    const res = await request(buildApp()).get('/app-error').expect(404);
    const body = res.body as ErrorBody;
    expect(body.error).toMatchObject({
      code: 'NOT_FOUND',
      message: 'Widget not found',
      details: { id: 'w1' },
    });
    expect(body.error.requestId).toBe(res.headers['x-request-id']);
  });

  it('hides internals of unknown errors behind a generic 500', async () => {
    const res = await request(buildApp()).get('/sync-boom').expect(500);
    const body = res.body as ErrorBody;
    expect(body.error.code).toBe('INTERNAL_ERROR');
    expect(body.error.message).toBe('Internal server error');
    expect(JSON.stringify(res.body)).not.toContain('hunter2');
  });

  it('catches rejections from async handlers (Express 5)', async () => {
    const res = await request(buildApp()).get('/async-boom').expect(500);
    const body = res.body as ErrorBody;
    expect(body.error.code).toBe('INTERNAL_ERROR');
    expect(JSON.stringify(res.body)).not.toContain('secret=abc');
  });
});
