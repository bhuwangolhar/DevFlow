import { Router } from 'express';
import type { SystemController } from './system.controller';
import { getMetadataRequest } from './system.schemas';

export function createSystemRouter(controller: SystemController): Router {
  const router = Router();
  router.get('/metadata/:key', getMetadataRequest, controller.getMetadata);
  return router;
}
