import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { RateLimitedError } from '../../common/errors/app-error';
import type { AuthController } from './auth.controller';
import { createRequireAuth, requireCsrfHeader } from './auth.middleware';
import { callbackRequest } from './auth.schemas';

export function createAuthRouter(controller: AuthController, accessSecret: string): Router {
  const router = Router();
  // In memory: enough for one instance, and reset when Render restarts it.
  const limit = (max: number) =>
    rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: max,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      handler: (_req, _res, next) => {
        next(new RateLimitedError());
      },
    });
  const signInLimit = limit(30);

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  router.get('/github/start', signInLimit, controller.githubStart);
  router.get('/github/callback', signInLimit, callbackRequest, controller.githubCallback);
  router.post('/demo', signInLimit, requireCsrfHeader, controller.demo);
  router.post('/refresh', limit(120), requireCsrfHeader, controller.refresh);
  router.post('/logout', signInLimit, requireCsrfHeader, controller.logout);
  router.get('/me', createRequireAuth(accessSecret), controller.me);
  return router;
}
