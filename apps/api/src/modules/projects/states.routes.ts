import type { ProjectRole } from '@devflow/shared';
import type { RequestHandler, Router } from 'express';
import type { Database } from '../../db/client';
import {
  createStateRequest,
  createStatesController,
  stateRequest,
  updateStateRequest,
} from './states.controller';
import { createStatesService } from './states.service';

export interface SettingsRouteDependencies {
  db: Database;
  requireRole: (minimum: ProjectRole) => RequestHandler;
  writeLimit: RequestHandler;
}

export function addStateRoutes(router: Router, deps: SettingsRouteDependencies): void {
  const { db, requireRole, writeLimit } = deps;
  const controller = createStatesController(createStatesService(db));
  const write = [writeLimit, requireRole('maintainer')];
  const one = '/:projectId/states/:stateId';

  router.get('/:projectId/states', requireRole('viewer'), controller.list);
  router.post('/:projectId/states', ...write, createStateRequest, controller.create);
  router.patch(one, ...write, stateRequest, updateStateRequest, controller.update);
  router.delete(one, ...write, stateRequest, controller.remove);
}
