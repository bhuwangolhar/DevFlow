import { Router } from 'express';
import type { HealthController } from './health.controller';

export function createHealthRouter(controller: HealthController): Router {
  const router = Router();
  router.get('/health', controller.liveness);
  router.get('/ready', controller.readiness);
  return router;
}
