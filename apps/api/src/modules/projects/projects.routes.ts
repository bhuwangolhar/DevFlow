import type { ProjectRole } from '@devflow/shared';
import { Router, type RequestHandler } from 'express';
import { createRateLimit } from '../../common/middleware/rate-limit';
import type { Database } from '../../db/client';
import { addLabelRoutes } from './labels.routes';
import { addStateRoutes } from './states.routes';
import type { ProjectsController } from './projects.controller';
import {
  addMemberRequest,
  createProjectRequest,
  memberRequest,
  updateMemberRequest,
  updateProjectRequest,
} from './projects.schemas';

export interface ProjectsRouterDependencies {
  controller: ProjectsController;
  requireAuth: RequestHandler;
  requireRole: (minimum: ProjectRole) => RequestHandler;
  db: Database;
}

export function createProjectsRouter(deps: ProjectsRouterDependencies): Router {
  const { controller, requireAuth, requireRole, db } = deps;
  const router = Router();
  const writeLimit = createRateLimit(100);
  // Order on every route: sign-in, then membership, then body validation.
  router.use(requireAuth);

  router.get('/', controller.list);
  router.post('/', writeLimit, createProjectRequest, controller.create);

  router.get('/:projectId', requireRole('viewer'), controller.get);
  router.patch(
    '/:projectId',
    writeLimit,
    requireRole('maintainer'),
    updateProjectRequest,
    controller.update,
  );

  router.get('/:projectId/members', requireRole('viewer'), controller.listMembers);
  router.post(
    '/:projectId/members',
    writeLimit,
    requireRole('owner'),
    addMemberRequest,
    controller.addMember,
  );
  router.patch(
    '/:projectId/members/:userId',
    writeLimit,
    requireRole('owner'),
    memberRequest,
    updateMemberRequest,
    controller.updateMember,
  );
  router.delete(
    '/:projectId/members/:userId',
    writeLimit,
    requireRole('owner'),
    memberRequest,
    controller.removeMember,
  );
  addStateRoutes(router, { db, requireRole, writeLimit });
  addLabelRoutes(router, { db, requireRole, writeLimit });
  return router;
}
