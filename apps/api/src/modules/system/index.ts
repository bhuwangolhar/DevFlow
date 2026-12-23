import type { Router } from 'express';
import type { DbExecutor } from '../../common/unit-of-work';
import { createSystemController } from './system.controller';
import { createSystemRepository } from './system.repository';
import { createSystemRouter } from './system.routes';
import { createSystemService } from './system.service';

export { registerSystemPaths } from './system.openapi';
export { createSystemRepository, type SystemRepository } from './system.repository';

export function createSystemModule(db: DbExecutor): Router {
  const service = createSystemService(createSystemRepository(db));
  return createSystemRouter(createSystemController(service));
}
