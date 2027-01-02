import type { Request, Response } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { RateLimitedError } from '../errors/app-error';

/**
 * In memory: enough for one instance, and reset when Render restarts it.
 * Signed-in callers are counted per user, everyone else per IP address.
 */
export function createRateLimit(max: number) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: max,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: (req: Request, res: Response) => {
      const userId: unknown = res.locals.userId;
      return typeof userId === 'string' ? userId : ipKeyGenerator(req.ip ?? 'unknown');
    },
    handler: (_req, _res, next) => {
      next(new RateLimitedError());
    },
  });
}
