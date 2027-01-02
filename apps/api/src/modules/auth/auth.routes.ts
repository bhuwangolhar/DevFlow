import { Router } from 'express';
import { createRateLimit } from '../../common/middleware/rate-limit';
import type { AuthController } from './auth.controller';
import { createRequireAuth, requireCsrfHeader } from './auth.middleware';
import { callbackRequest } from './auth.schemas';

export function createAuthRouter(controller: AuthController, accessSecret: string): Router {
  const router = Router();
  const signInLimit = createRateLimit(30);

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  router.get('/github/start', signInLimit, controller.githubStart);
  router.get('/github/callback', signInLimit, callbackRequest, controller.githubCallback);
  router.post('/demo', signInLimit, requireCsrfHeader, controller.demo);
  router.post('/refresh', createRateLimit(120), requireCsrfHeader, controller.refresh);
  router.post('/logout', signInLimit, requireCsrfHeader, controller.logout);
  router.get('/me', createRequireAuth(accessSecret), controller.me);
  return router;
}
