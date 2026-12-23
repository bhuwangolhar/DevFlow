import type { Router } from 'express';
import type { Logger } from 'pino';
import { createHealthController } from './health.controller';
import { createHealthRouter } from './health.routes';
import { createHealthService, type ReadinessCheck } from './health.service';

export type { ReadinessCheck } from './health.service';
export { registerHealthPaths } from './health.openapi';

export interface HealthModuleDependencies {
  readinessChecks: readonly ReadinessCheck[];
  logger: Logger;
}

export function createHealthModule(deps: HealthModuleDependencies): Router {
  const service = createHealthService(deps);
  return createHealthRouter(createHealthController(service));
}
