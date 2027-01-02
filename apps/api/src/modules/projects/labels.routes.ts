import type { Router } from 'express';
import {
  createLabelRequest,
  createLabelsController,
  labelRequest,
  updateLabelRequest,
} from './labels.controller';
import { createLabelsService } from './labels.service';
import type { SettingsRouteDependencies } from './states.routes';

export function addLabelRoutes(router: Router, deps: SettingsRouteDependencies): void {
  const { db, requireRole, writeLimit } = deps;
  const controller = createLabelsController(createLabelsService(db));
  const write = [writeLimit, requireRole('maintainer')];
  const one = '/:projectId/labels/:labelId';

  router.get('/:projectId/labels', requireRole('viewer'), controller.list);
  router.post('/:projectId/labels', ...write, createLabelRequest, controller.create);
  router.patch(one, ...write, labelRequest, updateLabelRequest, controller.update);
  router.delete(one, ...write, labelRequest, controller.remove);
}
