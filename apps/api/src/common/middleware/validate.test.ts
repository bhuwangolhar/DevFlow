import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { buildSilentLogger } from '../../test/helpers';
import { errorHandler } from './error-handler';
import { createHttpLogger } from './http-logger';
import { validate } from './validate';

const validator = validate({
  params: z.object({ id: z.coerce.number().int().positive() }),
  query: z.object({ tag: z.string().optional() }),
  body: z.object({ name: z.string().min(1) }),
});

const app = express();
app.use(createHttpLogger(buildSilentLogger()), express.json());
app.post('/items/:id', validator, (req, res) => {
  res.json(validator.data(req));
});
app.use(errorHandler);

describe('validate', () => {
  it('returns parsed and coerced data', async () => {
    const res = await request(app).post('/items/7?tag=a').send({ name: 'x' }).expect(200);
    expect(res.body).toEqual({ params: { id: 7 }, query: { tag: 'a' }, body: { name: 'x' } });
  });

  it('reports issues from every location at once', async () => {
    const res = await request(app).post('/items/abc').send({}).expect(400);
    const { error } = res.body as {
      error: { code: string; details: { issues: { location: string }[] } };
    };
    expect(error.code).toBe('VALIDATION_ERROR');
    expect(error.details.issues.map((issue) => issue.location)).toEqual(['params', 'body']);
  });

  it('fails loudly if the middleware did not run', () => {
    expect(() => validator.data({})).toThrow(/did not run/);
  });
});
